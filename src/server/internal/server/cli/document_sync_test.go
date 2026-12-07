package cli

import (
	"bytes"
	"encoding/json"
	"os"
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
	prepared := state("create-ready", "prepare-create", pending.PendingToken, "Source title")
	if prepared.CreationName == "" || prepared.CreationTitle != "Source title" || strings.Contains(prepared.CreationName, pending.PendingToken) {
		t.Fatalf("wrong recovery identity: %+v", prepared)
	}
	if again := state("create-prepared", "prepare-create", pending.PendingToken, "Source title"); again.CreationName != prepared.CreationName {
		t.Fatalf("creation marker changed on retry: %+v", again)
	}
	if _, err := execute("sync", "prepare-create", pending.PendingToken, "Different title"); err == nil {
		t.Fatal("replaced the intended title of a prepared create")
	}
	state("create-recorded", "record-create", pending.PendingToken, "provider-task")
	state("create-recorded", "record-create", pending.PendingToken, "provider-task")
	if _, err := execute("sync", "record-create", pending.PendingToken, "different-task"); err == nil {
		t.Fatal("replaced the ID of an outstanding provider create")
	}
	if recovery := state("found", "lookup", "1", "google-docs", "new:folder"); recovery.PendingOperationID != "provider-task" || recovery.CreationName != prepared.CreationName {
		t.Fatalf("creation recovery was lost across CLI calls: %+v", recovery)
	}
	state("bound", "bind", pending.PendingToken, "doc-id")
	mappingID := strconv.FormatInt(pending.ID, 10)
	if _, err := execute("sync", "forget", mappingID, "1", "doc-id"); err == nil {
		t.Fatal("forgot a pending mapping")
	}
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
	if found.DestinationID != "doc-id" || found.PendingToken != "" || found.SyncedAt != "" ||
		found.PendingOperationID != "" || found.CreationName != prepared.CreationName || found.CreationTitle != "Source title" {
		t.Fatalf("cancellation after creation lost the ID or advanced the baseline: %+v", found)
	}
	pending = state("ready", "begin", "1", "google-docs", "id:doc-id", "1", digest, blank)
	done := state("finished", "finish", pending.PendingToken, remote)
	if done.SourceHash != digest || done.DestinationHash != remote || done.SyncedAt == "" || done.PendingToken != "" ||
		done.CreationName != "" || done.CreationTitle != "" || done.PendingOperationID != "" {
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

	for _, args := range [][]string{
		{"sync", "forget", mappingID, "3", "doc-id"},
		{"sync", "forget", mappingID, "4", "other-id"},
	} {
		if _, err := execute(args...); err == nil {
			t.Fatalf("forgot a mapping with stale arguments: %v", args)
		}
	}
	state("forgotten", "forget", mappingID, "4", "doc-id")
	state("unmapped", "lookup", "1", "google-docs", "new:folder")
	replacement := state("ready", "begin", "1", "google-docs", "new:folder", "0", digest)
	newCreate := state("create-ready", "prepare-create", replacement.PendingToken, "Source title")
	if newCreate.ID == done.ID || newCreate.CreationName == prepared.CreationName {
		t.Fatal("a replacement reused the previous creation marker")
	}
	state("cancelled", "cancel", replacement.PendingToken)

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
