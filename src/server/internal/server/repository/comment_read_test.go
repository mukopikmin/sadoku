package repository

import (
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestReadCommentsGroupsRepliesByDocumentAndParent(t *testing.T) {
	repo := testRepository(t)
	for _, path := range []string{"a.md", "b.md"} {
		document, err := repo.Ensure(t.Context(), path)
		if err != nil {
			t.Fatal(err)
		}
		comments := model.Comments{}
		for range 3 {
			comments, _, err = model.ChangeComment("CreateComment", comments, model.CommentInput{StartLine: 1, EndLine: 1, Body: path}, "line", db.Now())
			if err != nil {
				t.Fatal(err)
			}
		}
		for _, id := range []int64{3, 1, 3} {
			comments, _, err = model.ChangeComment("CreateReply", comments, model.CommentInput{CommentID: id, Body: path}, "line", db.Now())
			if err != nil {
				t.Fatal(err)
			}
		}
		if err := repo.SaveComments(t.Context(), document.ID, comments); err != nil {
			t.Fatal(err)
		}
		got, err := repo.ReadComments(t.Context(), document.ID)
		if err != nil {
			t.Fatal(err)
		}
		for i, want := range comments.Comments {
			replies := got.Comments[i].Replies
			if replies == nil || len(replies) != len(want.Replies) {
				t.Fatalf("comment %d replies: %+v", i, replies)
			}
			for j, reply := range replies {
				if reply != want.Replies[j] {
					t.Fatalf("comment %d reply %d: %+v", i, j, reply)
				}
			}
		}
	}
}
