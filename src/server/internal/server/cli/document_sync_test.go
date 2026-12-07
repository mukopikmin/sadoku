package cli

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestDocumentSyncCLI(t *testing.T) {
	directory := t.TempDir()
	t.Setenv("SADOKU_COMMENTS_DIR", filepath.Join(directory, "comments"))
	source := filepath.Join(directory, "draft.md")
	if err := os.WriteFile(source, []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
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
	state := func(want string, args ...string) *model.DocumentSync {
		t.Helper()
		var result model.DocumentSyncResult
		out := run(append([]string{"sync"}, args...)...)
		if err := json.Unmarshal([]byte(out), &result); err != nil || result.Status != want {
			t.Fatalf("%v: want %s, got %s (%v)", args, want, out, err)
		}
		return result.Mapping
	}
	digest := strings.TrimSpace(run("sync", "digest", source))
	if digest != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
		t.Fatalf("wrong digest: %s", digest)
	}
	blank, remote, changed := strings.Repeat("b", 64), strings.Repeat("c", 64), strings.Repeat("d", 64)
	run("document", "add", source)
	run("document", "add", filepath.Join(directory, "second.md"), "--create")
	state("unmapped", "lookup", "1", "google-docs", "new:folder")
	if out := run("sync", "list"); strings.TrimSpace(out) != "[]" {
		t.Fatalf("unexpected initial mappings: %s", out)
	}
	pending := state("ready", "begin", "1", "google-docs", "new:folder", "0", digest)
	state("stale", "begin", "1", "google-docs", "new:folder", "0", digest)
	state("pending", "begin", "1", "google-docs", "new:folder", "1", digest)
	state("bound", "bind", pending.PendingToken, "doc-id")
	if _, err := execute("sync", "finish", pending.PendingToken, remote); err == nil {
		t.Fatal("finished before recording the pre-write fingerprint")
	}
	state("bound", "bind", pending.PendingToken, "doc-id", blank)
	if _, err := execute("sync", "bind", pending.PendingToken, "doc-id", remote); err == nil {
		t.Fatal("replaced the pre-write fingerprint")
	}
	if found := state("found", "lookup", "1", "google-docs", "id:doc-id"); found.PendingToken != pending.PendingToken {
		t.Fatalf("destination lookup did not resolve to the pending mapping: %+v", found)
	}
	if _, err := execute("sync", "lookup", "2", "google-docs", "id:doc-id"); err == nil {
		t.Fatal("another document claimed the destination")
	}
	state("cancelled", "cancel", pending.PendingToken)
	found := state("found", "lookup", "1", "google-docs", "new:folder")
	if found.DestinationID != "doc-id" || found.PendingToken != "" || found.SyncedAt != "" {
		t.Fatalf("cancellation after creation lost the ID or advanced the baseline: %+v", found)
	}
	pending = state("ready", "begin", "1", "google-docs", "id:doc-id", "1", digest, blank)
	done := state("finished", "finish", pending.PendingToken, remote)
	if done.SourceHash != digest || done.DestinationHash != remote || done.SyncedAt == "" || done.PendingToken != "" {
		t.Fatalf("wrong verified baseline: %+v", done)
	}
	state("unchanged", "begin", "1", "google-docs", "id:doc-id", "2", digest, remote)
	state("conflict", "begin", "1", "google-docs", "id:doc-id", "2", digest, changed)
	state("conflict", "begin", "1", "google-docs", "id:doc-id", "2", changed, blank)
	state("destination-unavailable", "begin", "1", "google-docs", "id:doc-id", "2", digest)
	pending = state("ready", "begin", "1", "google-docs", "id:doc-id", "2", changed, remote)
	state("cancelled", "cancel", pending.PendingToken)
	if found := state("found", "lookup", "1", "google-docs", "new:folder"); found.SourceHash != digest || found.SyncedAt != done.SyncedAt {
		t.Fatalf("cancel changed verified baseline: %+v", found)
	}
	pending = state("ready", "begin", "1", "google-docs", "id:doc-id", "3", changed, remote)
	state("finished", "finish", pending.PendingToken, changed)
	list := run("sync", "list", "1")
	var mappings []model.DocumentSync
	if err := json.Unmarshal([]byte(list), &mappings); err != nil || len(mappings) != 1 || mappings[0].DestinationHash != changed {
		t.Fatalf("unexpected mappings: %s (%v)", list, err)
	}

	var callers sync.WaitGroup
	reservations := make(chan model.DocumentSync, 6)
	for range 6 {
		callers.Go(func() {
			out, err := execute("sync", "begin", "2", "other-service", "id:existing", "0", digest, blank)
			var result model.DocumentSyncResult
			if decodeErr := json.Unmarshal([]byte(out), &result); err != nil || decodeErr != nil {
				t.Errorf("concurrent reservation: %v / %v: %s", err, decodeErr, out)
				return
			}
			switch result.Status {
			case "ready", "stale":
			default:
				t.Errorf("unexpected concurrent reservation: %s", out)
			}
			if result.Status == "ready" {
				reservations <- *result.Mapping
			}
		})
	}
	callers.Wait()
	close(reservations)
	for reservation := range reservations {
		mappings = append(mappings, reservation)
	}
	if len(mappings) != 2 || mappings[1].PendingToken == "" {
		t.Fatalf("expected one successful reservation: %+v", mappings)
	}
	state("cancelled", "cancel", mappings[1].PendingToken)
	state("unmapped", "lookup", "2", "other-service", "id:existing")
}
