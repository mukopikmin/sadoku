package cli

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestDocumentSyncCLI(t *testing.T) {
	directory := t.TempDir()
	comments := filepath.Join(directory, "comments")
	t.Setenv("SADOKU_COMMENTS_DIR", comments)
	execute := func(args ...string) (string, error) {
		var out bytes.Buffer
		err := Execute(t.Context(), args, &out, nil)
		return out.String(), err
	}
	run := func(args ...string) string {
		t.Helper()
		out, err := execute(args...)
		if err != nil {
			t.Fatalf("%v: %v", args, err)
		}
		return out
	}
	read := func(args ...string) model.DocumentSync {
		t.Helper()
		out := run(append([]string{"sync"}, args...)...)
		var record model.DocumentSync
		if err := json.Unmarshal([]byte(out), &record); err != nil {
			t.Fatalf("invalid record JSON: %s (%v)", out, err)
		}
		return record
	}
	list := func(args ...string) []model.DocumentSync {
		t.Helper()
		out := run(append([]string{"sync", "list"}, args...)...)
		var records []model.DocumentSync
		if err := json.Unmarshal([]byte(out), &records); err != nil || records == nil {
			t.Fatalf("expected a JSON array: %s (%v)", out, err)
		}
		return records
	}
	reject := func(args ...string) {
		t.Helper()
		if _, err := execute(append([]string{"sync"}, args...)...); err == nil {
			t.Fatalf("accepted sync %v", args)
		}
	}
	run("document", "add", filepath.Join(directory, "draft.md"), "--create")
	run("document", "add", filepath.Join(directory, "second.md"), "--create")
	const firstURL = "https://docs.example/document?id=one#body"
	const firstURLVariant = "HTTPS://DOCS.EXAMPLE:443/folder/../document?id=one#body"
	const secondURL = "http://other.example/page"
	if records := list("--document", "1", "--url", firstURL); len(records) != 0 {
		t.Fatalf("unexpected records: %+v", records)
	}
	source, destination, updated := strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)
	fingerprints := []string{"--source-hash", source, "--destination-hash", destination}
	firstArgs := []string{"--document", "1", "--url", firstURLVariant}
	for _, invalid := range []string{"", "example.org/doc", "/doc", "https://", "https:///doc", "https://user:pass@example.org/doc", "https://example.org/\ndoc", "javascript:alert(1)", "file:///tmp/doc.md"} {
		reject("list", "--url", invalid)
		reject(append([]string{"add", "--document", "1", "--url", invalid}, fingerprints...)...)
	}
	reject(append([]string{"add", "--document", "1"}, fingerprints...)...)
	if _, err := execute(append([]string{"sync", "add", "--document", "99", "--url", firstURL}, fingerprints...)...); err == nil ||
		!strings.Contains(err.Error(), "Document 99 not found. Register the source with sadoku document add.") {
		t.Fatalf("expected an actionable error for an unregistered document, got %v", err)
	}
	reject("list", "--document", "0")
	for _, args := range [][]string{
		{"sync", "list", "--service", "notion"},
		{"sync", "list", "--target", "id:doc"},
		{"sync", "list", "--destination", "doc"},
		{"sync", "list", "--source", "draft.md"},
	} {
		if _, err := execute(args...); err == nil || err.Error() != "unknown flag: "+args[2] {
			t.Fatalf("%v: expected unknown flag, got %v", args, err)
		}
	}
	if _, err := execute("document", "list", "--url", firstURL); err == nil {
		t.Fatal("accepted a sync-only option on document list")
	}

	if records := list(); len(records) != 0 {
		t.Fatalf("invalid input created a record: %+v", records)
	}
	first := read(append(append([]string{"add"}, firstArgs...), fingerprints...)...)
	if first.ID == 0 || first.URL != firstURL || first.Generation != 1 || first.SourceHash != source || first.DestinationHash != destination || first.SyncedAt == "" {
		t.Fatalf("wrong verified record: %+v", first)
	}
	recordID := strconv.FormatInt(first.ID, 10)
	second := read(append([]string{"add", "--document", "2", "--url", secondURL}, fingerprints...)...)
	database, err := db.Open(filepath.Join(comments, "sadoku.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	assertHistoryCount := func(documentID int64, want int) {
		t.Helper()
		var count int
		err := database.QueryRowContext(t.Context(), "SELECT count(*) FROM document_sync_history WHERE document_id = ?", documentID).Scan(&count)
		if err != nil || count != want {
			t.Fatalf("document %d history count = %d, want %d (%v)", documentID, count, want, err)
		}
	}
	assertHistoryCount(first.DocumentID, 1)
	assertHistoryCount(second.DocumentID, 1)
	if records := list("--document", "1", "--url", firstURL); !slices.Equal(records, []model.DocumentSync{first}) {
		t.Fatalf("wrong document and URL filter: %+v", records)
	}
	if records := list("--url", firstURLVariant); !slices.Equal(records, []model.DocumentSync{first}) {
		t.Fatalf("URL filter missed normalized destination: %+v", records)
	}
	if records := list("--document", "2"); !slices.Equal(records, []model.DocumentSync{second}) {
		t.Fatalf("wrong document filter: %+v", records)
	}
	if records := list("--document", "2", "--url", firstURL); len(records) != 0 {
		t.Fatalf("combined filter returned a different source's record: %+v", records)
	}
	reject(append(append([]string{"add"}, firstArgs...), fingerprints...)...)
	reject(append([]string{"add", "--document", "2", "--url", firstURL}, fingerprints...)...)
	reject("update", recordID, "--source-hash", source, "--destination-hash", updated)
	reject("update", recordID, "--generation", "1", "--source-hash", "bad-hash", "--destination-hash", updated)
	reject(append([]string{"update", recordID, "--generation", "1", "--url", secondURL}, fingerprints...)...)

	var callers sync.WaitGroup
	results := make(chan model.DocumentSync, 6)
	for range 6 {
		callers.Go(func() {
			out, err := execute("sync", "update", recordID, "--generation", "1", "--source-hash", source, "--destination-hash", updated)
			if err != nil {
				if !strings.Contains(err.Error(), "has changed") {
					t.Errorf("unexpected record error: %v", err)
				}
				return
			}
			var record model.DocumentSync
			if err := json.Unmarshal([]byte(out), &record); err != nil {
				t.Errorf("invalid record JSON: %s (%v)", out, err)
				return
			}
			results <- record
		})
	}
	callers.Wait()
	close(results)
	result, ok := <-results
	if !ok || result.ID != first.ID || result.Generation != 2 || result.URL != first.URL || result.DestinationHash != updated {
		t.Fatalf("wrong update result: %+v", result)
	}
	if _, ok := <-results; ok {
		t.Fatal("a stale competing update succeeded")
	}
	assertHistoryCount(first.DocumentID, 2)
	reject("delete", recordID, "--generation", "1")
	run("sync", "delete", recordID, "--generation", "2")
	if records := list("--url", firstURL); len(records) != 0 {
		t.Fatalf("deleted record remained visible: %+v", records)
	}
	assertHistoryCount(first.DocumentID, 2)
	replacement := read(append(append([]string{"add"}, firstArgs...), fingerprints...)...)
	if replacement.ID == first.ID {
		t.Fatalf("replacement reused the old record ID: %+v", replacement)
	}
	assertHistoryCount(first.DocumentID, 3)
	read(append([]string{"update", strconv.FormatInt(replacement.ID, 10), "--generation", "1"}, fingerprints...)...)
	assertHistoryCount(first.DocumentID, 3)
	reject("delete", recordID, "--generation", "1")
}
