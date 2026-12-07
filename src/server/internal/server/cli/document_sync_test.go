package cli

import (
	"bytes"
	"encoding/json"
	"path/filepath"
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
	read := func(args ...string) *model.DocumentSync {
		t.Helper()
		out := run(append([]string{"sync"}, args...)...)
		var record *model.DocumentSync
		if err := json.Unmarshal([]byte(out), &record); err != nil {
			t.Fatalf("invalid record JSON: %s (%v)", out, err)
		}
		return record
	}
	reject := func(args ...string) {
		t.Helper()
		if _, err := execute(append([]string{"sync"}, args...)...); err == nil {
			t.Fatalf("accepted sync %v", args)
		}
	}
	run("document", "add", filepath.Join(directory, "draft.md"), "--create")
	run("document", "add", filepath.Join(directory, "second.md"), "--create")
	if first := read("lookup", "1", "google-docs", "new:folder"); first != nil {
		t.Fatalf("unexpected record: %+v", first)
	}
	if list := run("sync", "list"); strings.TrimSpace(list) != "[]" {
		t.Fatalf("unexpected records: %s", list)
	}
	source, destination, updated := strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)
	reject("record", "1", "google-docs", "id:doc", "some-other-id", source, destination)
	reject("record", "1", "google-docs", "id:doc", "doc", "bad-hash", destination)

	first := read("record", "1", "google-docs", "new:folder", "doc", source, destination)
	if first == nil || first.Generation != 1 || first.SourceHash != source || first.DestinationHash != destination || first.SyncedAt == "" {
		t.Fatalf("wrong verified record: %+v", first)
	}
	mappingID := strconv.FormatInt(first.ID, 10)
	alias := read("lookup", "1", "google-docs", "id:doc")
	if alias == nil || *alias != *first {
		t.Fatalf("destination lookup did not find the same record: %+v", alias)
	}
	reject("lookup", "2", "google-docs", "id:doc")
	reject("record", "2", "google-docs", "new:folder", "doc", source, destination)
	reject("record", "1", "google-docs", "id:doc", "doc", source, updated)
	reject("record", "1", "google-docs", "new:another-folder", "doc", source, updated, mappingID, "1")

	var callers sync.WaitGroup
	results := make(chan model.DocumentSync, 6)
	for range 6 {
		callers.Go(func() {
			out, err := execute("sync", "record", "1", "google-docs", "id:doc", "doc", source, updated, mappingID, "1")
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
	if !ok || result.ID != first.ID || result.Generation != 2 || result.Target != "new:folder" || result.DestinationHash != updated {
		t.Fatalf("wrong update result: %+v", result)
	}
	if _, ok := <-results; ok {
		t.Fatal("a stale competing update succeeded")
	}
	var records []model.DocumentSync
	if out := run("sync", "list", "1"); json.Unmarshal([]byte(out), &records) != nil || len(records) != 1 || records[0] != result {
		t.Fatalf("unexpected records: %s", out)
	}
	reject("forget", mappingID, "1", "doc")
	reject("forget", mappingID, "2", "other")
	run("sync", "forget", mappingID, "2", "doc")
	if found := read("lookup", "1", "google-docs", "new:folder"); found != nil {
		t.Fatalf("forgotten record remained visible: %+v", found)
	}
	replacement := read("record", "1", "google-docs", "new:folder", "new-doc", source, destination)
	if replacement == nil || replacement.ID == first.ID {
		t.Fatalf("replacement reused the old mapping ID: %+v", replacement)
	}
}
