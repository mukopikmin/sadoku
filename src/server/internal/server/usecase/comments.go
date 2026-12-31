package usecase

import (
	"context"
	"errors"
	"os"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

type CommentRepository interface {
	SaveCommentEdits(context.Context, int64, int64, *string, []model.CommentEdit) error
	SaveComments(context.Context, int64, model.Comments) error
	ReadComments(context.Context, int64) (model.Comments, error)
	CommentProgress(context.Context, []int64) (map[int64]model.CommentProgress, error)
}

type CommentNotificationRepository interface {
	CommentsNotificationDirectory(context.Context) (string, error)
	CommentsNotificationSourcePath(context.Context, string) (string, error)
}

// CommentAccess supplies the storage and Markdown source for one document.
type CommentAccess struct {
	Read            func(context.Context) (model.Comments, error)
	ReadMarkdown    func(context.Context) (string, error)
	MatchesRevision func(context.Context, int64, string) (bool, error)
	Save            func(context.Context, model.Comments) error
	SaveEdits       func(context.Context, int64, *string, []model.CommentEdit) error
}

// CommentNotificationError reports a failed notification after comments were saved.
type CommentNotificationError struct{ Err error }

func (e *CommentNotificationError) Error() string { return e.Err.Error() }
func (e *CommentNotificationError) Unwrap() error { return e.Err }

func (access CommentAccess) load(ctx context.Context, readCurrent bool) (model.Comments, string, error) {
	var markdown string
	var sourceErr error
	if readCurrent {
		markdown, sourceErr = access.ReadMarkdown(ctx)
		if sourceErr != nil && !os.IsNotExist(sourceErr) {
			return model.Comments{}, "", sourceErr
		}
	}
	// Read after source I/O so edits made while it was pending are included.
	comments, err := access.Read(ctx)
	if err != nil {
		return model.Comments{}, "", err
	}
	if (!readCurrent || sourceErr != nil) && comments.SourceSnapshot != nil {
		return comments, *comments.SourceSnapshot, nil
	}
	return comments, markdown, sourceErr
}

func (access CommentAccess) List(ctx context.Context) (model.Comments, error) {
	comments, markdown, err := access.load(ctx, true)
	if err != nil {
		return model.Comments{}, err
	}
	changed := comments.SourceSnapshot == nil || *comments.SourceSnapshot != markdown
	comments = model.ResolveComments(comments, markdown)
	if changed && len(comments.Comments) > 0 {
		if err := access.Save(ctx, comments); err != nil {
			return model.Comments{}, err
		}
	}
	return comments, nil
}

func (access CommentAccess) Change(ctx context.Context, operation string, input model.CommentInput, now func() string) (any, error) {
	create := operation == "CreateComment"
	comments, markdown, err := access.load(ctx, create)
	if err != nil {
		return nil, err
	}
	if create {
		if input.ExpectedRevisionID != nil {
			if err := PositiveID(*input.ExpectedRevisionID); err != nil {
				return nil, err
			}
			matches, err := access.MatchesRevision(ctx, *input.ExpectedRevisionID, markdown)
			if err != nil {
				return nil, err
			}
			if !matches {
				return nil, Fail("aborted", "The document changed. Review the selected text before posting.")
			}
		}
		if err := validateCommentRange(input.StartLine, input.EndLine); err != nil {
			return nil, err
		}
	}
	updated, edit, err := model.ChangeComment(operation, comments, input, markdown, now())
	if err != nil {
		if errors.Is(err, model.ErrCommentRange) {
			return nil, Fail("invalid_argument", "Comment range does not exist.")
		}
		return nil, FromModelError(err)
	}
	var snapshot *string
	if create {
		snapshot = &markdown
	}
	if create && len(comments.Comments) > 0 && (comments.SourceSnapshot == nil || *comments.SourceSnapshot != markdown) {
		err = access.Save(ctx, updated)
	} else {
		err = access.SaveEdits(ctx, comments.Version, snapshot, []model.CommentEdit{edit})
	}
	if err != nil {
		return nil, err
	}
	if operation == "DeleteComment" || operation == "DeleteReply" {
		return struct{}{}, nil
	}
	comment := edit.Comment
	if !create && !comment.Stale && comments.SourceSnapshot != nil {
		comment.CurrentSourceText = model.RangeText(*comments.SourceSnapshot, comment.StartLine, comment.EndLine)
	}
	return comment, nil
}

func validateCommentRange(start, end int) error {
	if start < 1 {
		return Fail("invalid_argument", "Comment startLine must be a positive integer.")
	}
	if end < 1 {
		return Fail("invalid_argument", "Comment endLine must be a positive integer.")
	}
	if end < start {
		return Fail("invalid_argument", "Comment endLine must be greater than or equal to startLine.")
	}
	return nil
}
