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

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestDocumentSyncCLI(t *testing.T) {
	directory := t.TempDir()
	t.Setenv("SADOKU_COMMENTS_DIR", filepath.Join(directory, "comments"))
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
	if records := list("--document", "1", "--service", "google-docs", "--target", "new:folder"); len(records) != 0 {
		t.Fatalf("unexpected records: %+v", records)
	}
	source, destination, updated := strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)
	fingerprints := []string{"--source-hash", source, "--destination-hash", destination}
	google := []string{"--document", "1", "--service", "google-docs", "--target", "new:folder", "--destination", "doc"}
	reject(append([]string{"add", "--document", "1", "--service", "google-docs", "--target", "id:doc", "--destination", "other-id"}, fingerprints...)...)
	reject("list", "--target", "id:")
	reject("list", "--target", "id: doc")
	reject("list", "--target", "new:folder ")
	reject("list", "--target", "new:folder\tname")
	reject(append([]string{"add", "--document", "1", "--service", "google-docs", "--target", "new:folder", "--destination", " doc "}, fingerprints...)...)
	if _, err := execute(append([]string{"sync", "add", "--document", "99", "--service", "google-docs", "--target", "id:doc"}, fingerprints...)...); err == nil ||
		!strings.Contains(err.Error(), "Document 99 not found. Register the source with sadoku document add.") {
		t.Fatalf("expected an actionable error for an unregistered document, got %v", err)
	}
	reject("list", "--document", "0")
	for _, args := range [][]string{
		{"sync", "list", "--destination", "doc"},
		{"sync", "list", "--source", "draft.md"},
	} {
		if _, err := execute(args...); err == nil || err.Error() != "Invalid sync list arguments. See sadoku --help." {
			t.Fatalf("%v: expected invalid sync list arguments, got %v", args, err)
		}
	}
	if _, err := execute("document", "list", "--service", "google-docs"); err == nil {
		t.Fatal("accepted a sync-only option on document list")
	}

	if records := list(); len(records) != 0 {
		t.Fatalf("invalid input created a record: %+v", records)
	}
	first := read(append(append([]string{"add"}, google...), fingerprints...)...)
	if first.ID == 0 || first.Generation != 1 || first.SourceHash != source || first.DestinationHash != destination || first.SyncedAt == "" {
		t.Fatalf("wrong verified record: %+v", first)
	}
	recordID := strconv.FormatInt(first.ID, 10)
	notion := read(append([]string{"add", "--document", "2", "--service", "notion", "--target", "id:doc"}, fingerprints...)...)
	if notion.DestinationID != "doc" {
		t.Fatalf("destination ID was not inferred: %+v", notion)
	}
	if records := list("--document", "1", "--service", "google-docs", "--target", "new:folder"); !slices.Equal(records, []model.DocumentSync{first}) {
		t.Fatalf("wrong parent filter: %+v", records)
	}
	if records := list("--service", "google-docs", "--target", "id:doc"); !slices.Equal(records, []model.DocumentSync{first}) {
		t.Fatalf("destination filter missed a record created by parent: %+v", records)
	}
	if records := list("--document", "2", "--target", "id:doc"); !slices.Equal(records, []model.DocumentSync{notion}) {
		t.Fatalf("wrong document filter: %+v", records)
	}
	if records := list("--target", "id:doc"); !slices.Equal(records, []model.DocumentSync{first, notion}) {
		t.Fatalf("destination filter dropped a matching service: %+v", records)
	}
	reject(append(append([]string{"add"}, google...), fingerprints...)...)
	reject(append([]string{"add", "--document", "2", "--service", "google-docs", "--target", "id:doc"}, fingerprints...)...)
	reject("update", recordID, "--source-hash", source, "--destination-hash", updated)
	reject("update", recordID, "--generation", "1", "--source-hash", "bad-hash", "--destination-hash", updated)
	reject(append([]string{"update", recordID, "--generation", "1", "--destination", "other-id"}, fingerprints...)...)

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
	if !ok || result.ID != first.ID || result.Generation != 2 || result.Target != first.Target || result.DestinationID != first.DestinationID || result.DestinationHash != updated {
		t.Fatalf("wrong update result: %+v", result)
	}
	if _, ok := <-results; ok {
		t.Fatal("a stale competing update succeeded")
	}
	reject("delete", recordID, "--generation", "1")
	run("sync", "delete", recordID, "--generation", "2")
	if records := list("--service", "google-docs", "--target", "id:doc"); len(records) != 0 {
		t.Fatalf("deleted record remained visible: %+v", records)
	}
	replacement := read(append(append([]string{"add"}, google...), fingerprints...)...)
	if replacement.ID == first.ID {
		t.Fatalf("replacement reused the old record ID: %+v", replacement)
	}
	reject("delete", recordID, "--generation", "1")
}
