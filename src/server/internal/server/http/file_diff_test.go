package http_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
)

func TestApplyFileDiff(t *testing.T) {
	_, server, document := setup(t)
	client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL, connect.WithProtoJSON())
	ctx := context.Background()
	list, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{}))
	if err != nil || len(list.Msg.Documents) != 1 {
		t.Fatalf("list: %v, %v", list, err)
	}
	id := list.Msg.Documents[0].Id
	apply := func(diff string) (*connect.Response[pb.ApplyFileDiffResponse], error) {
		t.Helper()
		return client.ApplyFileDiff(ctx, connect.NewRequest(&pb.ApplyFileDiffRequest{
			DocumentId: id, Diff: diff,
		}))
	}
	root := filepath.Dir(document)
	target := filepath.Join(root, "app.txt")
	original := "one\r\ntwo\r\nthree\r\nfour"
	if err := os.WriteFile(target, []byte(original), 0600); err != nil {
		t.Fatal(err)
	}
	assertFile := func(filename, want string) {
		t.Helper()
		contents, err := os.ReadFile(filename)
		if err != nil || string(contents) != want {
			t.Fatalf("contents = %q, error = %v, want %q", contents, err, want)
		}
	}
	diff := "diff --git a/app.txt b/app.txt\nindex 123..456 100644\n--- a/app.txt\n+++ b/app.txt\n" +
		"@@ -1,2 +1,3 @@\n one\n-two\n+second\n+extra\n" +
		"@@ -4 +5 @@\n-four\n\\ No newline at end of file\n+last\n\\ No newline at end of file"
	for _, tc := range []struct {
		name, patch string
		code        connect.Code
	}{
		{"stale second hunk", strings.Replace(diff, "-four", "-different", 1), connect.CodeAborted},
		{"malformed count", strings.Replace(diff, "+1,3", "+1,4", 1), connect.CodeInvalidArgument},
		{"second file", diff + "\n--- readme.md\n+++ readme.md\n@@ -1 +1 @@\n-# Title\n+# Changed\n", connect.CodeInvalidArgument},
		{"traversal", strings.ReplaceAll(diff, "app.txt", "../outside.txt"), connect.CodeInvalidArgument},
		{"git metadata", strings.ReplaceAll(diff, "app.txt", ".git/config"), connect.CodeInvalidArgument},
		{"missing file", strings.ReplaceAll(diff, "app.txt", "missing.txt"), connect.CodeNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := apply(tc.patch); connect.CodeOf(err) != tc.code {
				t.Fatalf("apply returned %v, want %v", err, tc.code)
			}
			assertFile(target, original)
			assertFile(document, "# Title\n\nBody\n")
		})
	}
	t.Run("symlink", func(t *testing.T) {
		outside := filepath.Join(t.TempDir(), "outside.txt")
		if err := os.WriteFile(outside, []byte(original), 0600); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(outside, filepath.Join(root, "link.txt")); err != nil {
			t.Skipf("symlinks unavailable: %v", err)
		}
		if _, err := apply(strings.ReplaceAll(diff, "app.txt", "link.txt")); connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("apply through a symlink: %v", err)
		}
		assertFile(outside, original)
	})
	response, err := apply(diff)
	if err != nil || response.Msg.RelativePath != "app.txt" {
		t.Fatalf("apply: %v, %v", response, err)
	}
	want := "one\r\nsecond\r\nextra\r\nthree\r\nlast"
	assertFile(target, want)
	if _, err := apply(diff); connect.CodeOf(err) != connect.CodeAborted {
		t.Fatalf("second application: %v", err)
	}
	assertFile(target, want)
	assertFile(document, "# Title\n\nBody\n")
}
