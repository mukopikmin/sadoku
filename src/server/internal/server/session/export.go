package session

import (
	"context"
	"errors"
	"maps"
	"regexp"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

// Capture the request's immutable source and release Mu during GitHub I/O.
// Local edits and head monitoring must remain available while export is pending.
func (s *Session) exportOutsideLock(ctx context.Context, doc model.Document, in ExportInput) (any, error) {
	pull := *s.GitHub
	view := &Session{Repositories: Repositories{Documents: s.Repositories.Documents, Comments: s.Repositories.Comments}, Sources: maps.Clone(s.Sources), CommentIDs: maps.Clone(s.CommentIDs), GitHub: &pull, ReadRemote: s.ReadRemote}
	assertTarget := func() error {
		s.Mu.Lock()
		defer s.Mu.Unlock()
		current, err := s.Find(doc.ID)
		if err != nil || current.Deleted {
			return exportFailure("export_unavailable")
		}
		if current.RelativePath != doc.RelativePath || s.Sources[doc.ID] != view.Sources[doc.ID] {
			return exportFailure("export_out_of_sync")
		}
		return nil
	}
	s.Mu.Unlock()
	defer s.Mu.Lock()
	return view.exportComment(ctx, doc, in, assertTarget)
}

type ExportInput struct {
	DocumentID, CommentID                       int64
	HeadSHA, DisplayedMarkdown, CreatedAt, Body string
	StartLine, EndLine                          int
}

func (s *Session) ExportCommentToGitHub(ctx context.Context, in ExportInput) (any, error) {
	if !s.exporting.CompareAndSwap(false, true) {
		return nil, exportFailure("export_busy")
	}
	defer s.exporting.Store(false)
	s.Mu.Lock()
	defer s.Mu.Unlock()
	doc, err := s.Find(in.DocumentID)
	if err != nil {
		return nil, exportFailure("export_document_not_found")
	}
	if s.GitHub == nil {
		return nil, usecase.Fail("not_found", `{"error":{"code":"export_unavailable"}}`)
	}
	in.Body = model.TrimSpace(in.Body)
	if in.Body == "" || in.StartLine < 1 || in.EndLine < in.StartLine || in.CreatedAt == "" || !regexp.MustCompile(`^[a-f0-9]{40,64}$`).MatchString(in.HeadSHA) {
		return nil, usecase.Fail("invalid_argument", `{"error":{"code":"export_invalid_request"}}`)
	}
	result, err := s.exportOutsideLock(ctx, doc, in)
	if err != nil {
		var failure *usecase.Failure
		if errors.As(err, &failure) && strings.HasPrefix(failure.Message, `{"error":{"code":"export_`) {
			return nil, err
		}
		return nil, exportFailure("export_failed")
	}
	return result, nil
}
