package session

import (
	"context"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

type countingCommentReads struct {
	usecase.CommentRepository
	reads int
}

func (r *countingCommentReads) ReadComments(ctx context.Context, id int64) (model.Comments, error) {
	r.reads++
	return r.CommentRepository.ReadComments(ctx, id)
}

func TestListCommentsReadsOnceAfterSourceIO(t *testing.T) {
	s, repo := snapshotSession(t, 1)
	counter := &countingCommentReads{CommentRepository: repo}
	s.Repositories.Comments = counter
	id := s.Documents[0].ID
	s.ReadRemote = func(ctx context.Context, source string) (string, error) {
		doc, _, err := model.ChangeComment("CreateComment", model.Comments{}, model.CommentInput{StartLine: 1, EndLine: 1, Body: "concurrent review"}, "text", db.Now())
		if err != nil {
			return "", err
		}
		return "text", repo.SaveComments(ctx, id, doc)
	}
	result, err := s.Invoke(t.Context(), "ListComments", Input{DocumentID: ID(id)})
	if err != nil {
		t.Fatal(err)
	}
	got := result.(model.Comments)
	if counter.reads != 1 || len(got.Comments) != 1 || got.Comments[0].Body != "concurrent review" {
		t.Fatalf("reads=%d comments=%+v", counter.reads, got)
	}
}
