package session

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	u "github.com/mukopikmin/sadoku/internal/server/usecase"
)

const maxSuggestionTargetBytes = 32 << 20

func (s *Session) ApplySuggestion(ctx context.Context, documentID, commentID int64, replacement *string) (any, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	doc, err := s.Find(documentID)
	if err != nil {
		return nil, err
	}
	source := s.Sources[doc.ID]
	_, _, remote := Source(source)
	if remote || s.GitHub != nil || doc.Deleted {
		return nil, u.Fail("failed_precondition", "Open a local document to apply a suggestion.")
	}
	if replacement == nil || strings.ContainsRune(*replacement, 0) {
		return nil, u.Fail("invalid_argument", "Provide the suggestion text.")
	}
	if err := SafeLocal(s.Root, source, false); err != nil {
		if os.IsNotExist(err) {
			return nil, u.Fail("not_found", "The original document no longer exists.")
		}
		return nil, err
	}
	name, err := filepath.Rel(s.Root, source)
	if err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(s.Root)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	contents, info, err := readSuggestionTarget(root, name)
	if err != nil {
		return nil, err
	}
	if len(contents) > maxSuggestionTargetBytes || !utf8.Valid(contents) || bytes.ContainsRune(contents, 0) {
		return nil, u.Fail("failed_precondition", "The document must be a UTF-8 text file of at most 32 MiB.")
	}
	comments, err := s.readComments(ctx, doc.ID)
	if err != nil {
		return nil, err
	}
	markdown := string(contents)
	comments = model.ResolveComments(comments, markdown)
	for _, comment := range comments.Comments {
		if comment.ID != commentID {
			continue
		}
		if comment.Resolved {
			return nil, u.Fail("failed_precondition", "Reopen the comment before applying a suggestion.")
		}
		current := model.RangeText(markdown, comment.StartLine, comment.EndLine)
		if comment.Stale || current == nil || comment.SourceText == nil || *current != *comment.SourceText {
			return nil, u.Fail("aborted", "The commented text has changed. Review the current document and update the suggestion.")
		}
		updated := replaceSuggestionLines(markdown, comment.StartLine, comment.EndLine, *replacement)
		if updated == markdown {
			return nil, u.Fail("failed_precondition", "The suggestion does not change the document.")
		}
		_, resolution, err := model.ChangeComment("SetCommentResolution", comments, model.CommentInput{CommentID: commentID, Resolved: true}, markdown, db.Now())
		if err != nil {
			return nil, u.FromModelError(err)
		}
		updatedInfo, err := replaceSuggestionTarget(root, name, info, contents, []byte(updated))
		if err != nil {
			return nil, err
		}
		// Finish the resolution or restore the file once the suggestion is written.
		resolveCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		err = s.Repositories.Comments.SaveCommentEdits(resolveCtx, doc.ID, comments.Version, nil, []model.CommentEdit{resolution})
		var notificationErr *u.CommentNotificationError
		if err != nil && !errors.As(err, &notificationErr) {
			if _, restoreErr := replaceSuggestionTarget(root, name, updatedInfo, []byte(updated), contents); restoreErr != nil {
				return nil, u.Fail("aborted", "The suggestion was written, but the comment could not be resolved and the original file could not be restored. Check the file before retrying.")
			}
			return nil, err
		}
		return map[string]string{"relativePath": filepath.ToSlash(name)}, nil
	}
	return nil, u.Fail("not_found", "Comment not found.")
}

func replaceSuggestionLines(markdown string, start, end int, replacement string) string {
	lines := strings.SplitAfter(markdown, "\n")
	prefix, suffix := strings.Join(lines[:start-1], ""), strings.Join(lines[end:], "")
	if replacement == "" {
		return prefix + suffix
	}
	eol := "\n"
	if firstBreak := strings.IndexByte(markdown, '\n'); firstBreak > 0 && markdown[firstBreak-1] == '\r' {
		eol = "\r\n"
	}
	replacement = strings.ReplaceAll(strings.ReplaceAll(replacement, "\r\n", "\n"), "\n", eol)
	lastLine := lines[end-1]
	switch {
	case strings.HasSuffix(lastLine, "\r\n"):
		replacement += "\r\n"
	case strings.HasSuffix(lastLine, "\n"):
		replacement += "\n"
	}
	return prefix + replacement + suffix
}

func readSuggestionTarget(root *os.Root, name string) ([]byte, os.FileInfo, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, u.Fail("failed_precondition", "The document must be a regular file.")
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = file.Close() }()
	contents, err := io.ReadAll(io.LimitReader(file, maxSuggestionTargetBytes+1))
	return contents, info, err
}

func replaceSuggestionTarget(root *os.Root, name string, info os.FileInfo, original, updated []byte) (os.FileInfo, error) {
	// Create and rename the temporary file through the open root so a directory
	// moved or replaced during the request cannot redirect writes outside it.
	temp := filepath.Join(filepath.Dir(name), ".sadoku-"+rand.Text())
	file, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Remove(temp) }()
	if err = file.Chmod(info.Mode().Perm()); err == nil {
		_, err = file.Write(updated)
	}
	if err == nil {
		err = file.Sync()
	}
	var updatedInfo os.FileInfo
	if err == nil {
		updatedInfo, err = file.Stat()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return nil, err
	}

	conflict := u.Fail("aborted", "The file changed while the suggestion was being applied. Check the current file and try again.")
	contents, latest, err := readSuggestionTarget(root, name)
	if err != nil || !os.SameFile(info, latest) || latest.Mode() != info.Mode() || !bytes.Equal(original, contents) {
		return nil, conflict
	}
	return updatedInfo, root.Rename(temp, name)
}
