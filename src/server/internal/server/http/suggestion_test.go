package http_test

import (
	"os"
	"path/filepath"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
	"github.com/mukopikmin/sadoku/internal/server/repository"
)

func TestApplySuggestion(t *testing.T) {
	s, server, document := setup(t)
	repo, ok := s.Repositories.Comments.(*repository.Repository)
	if !ok {
		t.Fatal("expected the SQLite repository")
	}
	client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL, connect.WithProtoJSON())
	ctx := t.Context()
	list, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{}))
	if err != nil || len(list.Msg.Documents) != 1 {
		t.Fatalf("list: %v, %v", list, err)
	}
	id := list.Msg.Documents[0].Id
	write := func(text string) {
		t.Helper()
		if err := os.WriteFile(document, []byte(text), 0600); err != nil {
			t.Fatal(err)
		}
	}
	assertFile := func(t *testing.T, name, want string) {
		t.Helper()
		contents, err := os.ReadFile(name)
		if err != nil || string(contents) != want {
			t.Fatalf("contents = %q, error = %v, want %q", contents, err, want)
		}
	}
	addComment := func(start, end uint32, replacement string) uint64 {
		t.Helper()
		result, err := client.CreateComment(ctx, connect.NewRequest(&pb.CreateCommentRequest{
			DocumentId: id, StartLine: start, EndLine: end, Body: "```suggest\n" + replacement + "\n```",
		}))
		if err != nil {
			t.Fatal(err)
		}
		return result.Msg.Id
	}
	apply := func(commentID uint64, replacement *string) (*connect.Response[pb.ApplySuggestionResponse], error) {
		return client.ApplySuggestion(ctx, connect.NewRequest(&pb.ApplySuggestionRequest{
			DocumentId: id, CommentId: commentID, Replacement: replacement,
		}))
	}
	getComment := func(t *testing.T, commentID uint64) *pb.Comment {
		t.Helper()
		result, err := client.ListComments(ctx, connect.NewRequest(&pb.ListCommentsRequest{DocumentId: id}))
		if err != nil {
			t.Fatal(err)
		}
		for _, comment := range result.Msg.Comments {
			if comment.Id == commentID {
				return comment
			}
		}
		t.Fatalf("comment %d not found", commentID)
		return nil
	}

	original := "one\r\ntwo\r\nthree\r\nfour"
	write(original)
	replacement := "updated second\nupdated third  "
	commentID := addComment(2, 3, replacement)
	otherID := addComment(1, 1, "updated first")
	if _, err := client.CreateReply(ctx, connect.NewRequest(&pb.CreateReplyRequest{
		DocumentId: id, CommentId: commentID, Body: "```suggest\n" + replacement + "\n```",
	})); err != nil {
		t.Fatal(err)
	}
	if _, err := apply(commentID, nil); connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("missing replacement: %v", err)
	}
	if _, err := apply(0, &replacement); connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("missing comment: %v", err)
	}
	assertFile(t, document, original)

	modified := "one\r\nchanged by someone else\r\nthree\r\nfour"
	write(modified)
	if _, err := apply(commentID, &replacement); connect.CodeOf(err) != connect.CodeAborted {
		t.Fatalf("changed selection: %v", err)
	}
	assertFile(t, document, modified)

	// An unrelated insertion moves the comment without changing its selection.
	moved := "preamble\r\n" + original
	write(moved)
	t.Run("resolution write fails", func(t *testing.T) {
		if _, err := repo.DB.ExecContext(ctx, `CREATE TRIGGER reject_suggestion_resolution
			BEFORE UPDATE OF resolved ON comment WHEN NEW.resolved = 1
			BEGIN SELECT RAISE(ABORT, 'cannot save resolution'); END`); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if _, err := repo.DB.ExecContext(ctx, "DROP TRIGGER reject_suggestion_resolution"); err != nil {
				t.Error(err)
			}
		})
		if _, err := apply(commentID, &replacement); connect.CodeOf(err) != connect.CodeInternal {
			t.Fatalf("resolution failure: %v", err)
		}
		assertFile(t, document, moved)
		if getComment(t, commentID).Resolved {
			t.Fatal("comment resolved after the write failed")
		}
	})
	response, err := apply(commentID, &replacement)
	if err != nil || response.Msg.RelativePath != "readme.md" {
		t.Fatalf("apply: %v, %v", response, err)
	}
	want := "preamble\r\none\r\nupdated second\r\nupdated third  \r\nfour"
	assertFile(t, document, want)
	if comment := getComment(t, commentID); !comment.Resolved || comment.ResolvedAt == nil || comment.ResolvedBy.GetType() != "human" || len(comment.Replies) != 1 {
		t.Fatalf("expected the parent comment to be resolved with its reply: %v", comment)
	}
	if getComment(t, otherID).Resolved {
		t.Fatal("an unrelated comment was resolved")
	}
	if _, err := apply(commentID, &replacement); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("second application: %v", err)
	}
	assertFile(t, document, want)

	// A present but empty replacement deletes the selected lines.
	empty := ""
	deleteComment := addComment(5, 5, empty)
	t.Run("notification fails after resolution", func(t *testing.T) {
		path, err := repo.CommentsNotificationSourcePath(ctx, document)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.Remove(path); err != nil {
			t.Fatal(err)
		}
		if err = os.Mkdir(path, 0700); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if err := os.Remove(path); err != nil {
				t.Error(err)
			}
		})
		if _, err := apply(deleteComment, &empty); err != nil {
			t.Fatal(err)
		}
	})
	want = "preamble\r\none\r\nupdated second\r\nupdated third  \r\n"
	assertFile(t, document, want)
	if !getComment(t, deleteComment).Resolved {
		t.Fatal("expected the comment to resolve after deleting the selected lines")
	}

	t.Run("symlink", func(t *testing.T) {
		outside := filepath.Join(t.TempDir(), "outside.md")
		if err := os.Rename(document, outside); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(outside, document); err != nil {
			t.Skipf("symlinks unavailable: %v", err)
		}
		if _, err := apply(deleteComment, &empty); connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("apply through a symlink: %v", err)
		}
		assertFile(t, outside, want)
	})
}
