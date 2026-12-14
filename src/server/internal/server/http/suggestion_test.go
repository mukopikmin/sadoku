package http_test

import (
	"os"
	"path/filepath"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
)

func TestApplySuggestion(t *testing.T) {
	_, server, document := setup(t)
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
	assertFile := func(name, want string) {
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

	original := "one\r\ntwo\r\nthree\r\nfour"
	write(original)
	replacement := "updated second\nupdated third  "
	commentID := addComment(2, 3, replacement)
	if _, err := apply(commentID, nil); connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("missing replacement: %v", err)
	}
	if _, err := apply(0, &replacement); connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("missing comment: %v", err)
	}
	assertFile(document, original)

	modified := "one\r\nchanged by someone else\r\nthree\r\nfour"
	write(modified)
	if _, err := apply(commentID, &replacement); connect.CodeOf(err) != connect.CodeAborted {
		t.Fatalf("changed selection: %v", err)
	}
	assertFile(document, modified)

	// An unrelated insertion moves the comment without changing its selection.
	write("preamble\r\n" + original)
	response, err := apply(commentID, &replacement)
	if err != nil || response.Msg.RelativePath != "readme.md" {
		t.Fatalf("apply: %v, %v", response, err)
	}
	want := "preamble\r\none\r\nupdated second\r\nupdated third  \r\nfour"
	assertFile(document, want)
	if _, err := apply(commentID, &replacement); connect.CodeOf(err) != connect.CodeAborted {
		t.Fatalf("second application: %v", err)
	}
	assertFile(document, want)

	// A present but empty replacement deletes the selected lines.
	empty := ""
	deleteComment := addComment(5, 5, empty)
	if _, err := apply(deleteComment, &empty); err != nil {
		t.Fatal(err)
	}
	want = "preamble\r\none\r\nupdated second\r\nupdated third  \r\n"
	assertFile(document, want)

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
		assertFile(outside, want)
	})
}
