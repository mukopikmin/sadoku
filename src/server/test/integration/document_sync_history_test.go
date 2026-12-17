package integration_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
	"github.com/mukopikmin/sadoku/internal/server/cli"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestPreviewShowsSavedSyncHistoryForItsDocument(t *testing.T) {
	file := markdownFile(t, "source.md", "# Source")
	otherFile := markdownFile(t, "other.md", "# Other")
	baseURL, _ := startServer(t, file, 0, true)
	client := previewv1connect.NewPreviewServiceClient(http.DefaultClient, baseURL, connect.WithProtoJSON())
	ctx := t.Context()

	run := func(args ...string) []byte {
		t.Helper()
		var out bytes.Buffer
		if err := cli.Execute(ctx, args, &out, nil); err != nil {
			t.Fatalf("%v: %v", args, err)
		}
		return out.Bytes()
	}
	read := func(docID, beforeID uint64) *pb.ListDocumentSyncHistoryResponse {
		t.Helper()
		response, err := client.ListDocumentSyncHistory(ctx, connect.NewRequest(&pb.ListDocumentSyncHistoryRequest{
			DocumentId: docID, BeforeId: beforeID,
		}))
		if err != nil {
			t.Fatal(err)
		}
		if response.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("sync history response is cacheable")
		}
		return response.Msg
	}
	documents, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{}))
	if err != nil || len(documents.Msg.Documents) != 1 {
		t.Fatalf("preview document list: %v (%v)", documents, err)
	}
	documentID := documents.Msg.Documents[0].Id
	if events := read(documentID, 0).Events; len(events) != 0 {
		t.Fatalf("unexpected initial history: %v", events)
	}
	var outside struct{ ID uint64 }
	if err := json.Unmarshal(run("document", "add", otherFile), &outside); err != nil {
		t.Fatal(err)
	}
	const destination = "https://docs.example/current"
	const otherDestination = "https://docs.example/other"
	digest := strings.Repeat("a", 64)
	add := func(docID uint64, url string) []byte {
		return run("sync", "add", "--document", fmt.Sprint(docID), "--url", url,
			"--source-hash", digest, "--destination-hash", digest)
	}
	var record model.DocumentSync
	if err := json.Unmarshal(add(documentID, destination), &record); err != nil {
		t.Fatal(err)
	}
	original := read(documentID, 0).Events
	if len(original) != 1 || original[0].Url != destination || original[0].SyncedAt != record.SyncedAt {
		t.Fatalf("expected one event for the initial result: %v", original)
	}
	add(outside.ID, otherDestination)
	if _, err := client.ListDocumentSyncHistory(ctx, connect.NewRequest(&pb.ListDocumentSyncHistoryRequest{DocumentId: outside.ID})); connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("expected out-of-session document to be hidden, got %v", err)
	}

	update := func(generation int, sourceHash string) {
		run("sync", "update", fmt.Sprint(record.ID), "--generation", fmt.Sprint(generation),
			"--source-hash", sourceHash, "--destination-hash", digest)
	}
	update(1, digest)
	if events := read(documentID, 0).Events; len(events) != 1 || events[0].Id != original[0].Id || events[0].SyncedAt != original[0].SyncedAt {
		t.Fatalf("unchanged fingerprints affected history: %v", events)
	}
	for i := range 20 {
		update(i+2, fmt.Sprintf("%064x", i))
	}
	run("sync", "delete", fmt.Sprint(record.ID), "--generation", "22")

	first := read(documentID, 0)
	if len(first.Events) != 20 || first.NextBeforeId != first.Events[19].Id {
		t.Fatalf("expected a first page and cursor: %v", first)
	}
	for i, event := range first.Events {
		if event.Url != destination || event.Id == original[0].Id {
			t.Fatalf("event %d belongs outside the page: %v", i, event)
		}
		if i > 0 {
			previous := first.Events[i-1]
			if event.SyncedAt > previous.SyncedAt || (event.SyncedAt == previous.SyncedAt && event.Id >= previous.Id) {
				t.Fatalf("events are out of order: %v then %v", previous, event)
			}
		}
	}
	// A newly registered destination must not shift an in-progress page.
	const newDestination = "https://docs.example/new"
	add(documentID, newDestination)
	last := read(documentID, first.NextBeforeId)
	if len(last.Events) != 1 || last.Events[0].Id != original[0].Id || last.NextBeforeId != 0 {
		t.Fatalf("expected only the original event on the last page: %v", last)
	}
	if newest := read(documentID, 0).Events[0]; newest.Url != newDestination {
		t.Fatalf("expected the new destination when starting over: %v", newest)
	}
}
