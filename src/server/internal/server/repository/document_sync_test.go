package repository

import (
	"path/filepath"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestSyncHistoryWriteFailureRollsBackBaseline(t *testing.T) {
	ctx := t.Context()
	database, err := db.Open(filepath.Join(t.TempDir(), "sadoku.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	repo := &Repository{DB: database}
	document, err := repo.Ensure(ctx, "source.md")
	if err != nil {
		t.Fatal(err)
	}
	baseline, err := repo.AddDocumentSync(ctx, model.DocumentSync{
		DocumentID: document.ID, URL: "https://example.org/doc", SourceHash: "source", DestinationHash: "destination",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := database.ExecContext(ctx, `CREATE TRIGGER fail_sync_history BEFORE INSERT ON document_sync_history
		BEGIN SELECT RAISE(ABORT, 'cannot write history'); END`); err != nil {
		t.Fatal(err)
	}
	update := *baseline
	update.DestinationHash = "changed"
	if _, err := repo.UpdateDocumentSync(ctx, update); err == nil {
		t.Fatal("baseline write succeeded despite the history write failure")
	}
	current, err := repo.DocumentSyncs(ctx, model.DocumentSyncFilter{DocumentID: document.ID})
	if err != nil || len(current) != 1 || current[0] != *baseline {
		t.Fatalf("failed history write changed the baseline: %v (%v)", current, err)
	}
	if _, err := database.ExecContext(ctx, "DROP TRIGGER fail_sync_history"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.UpdateDocumentSync(ctx, update); err != nil {
		t.Fatalf("could not retry the same generation: %v", err)
	}
	if _, err := repo.UpdateDocumentSync(ctx, update); err == nil {
		t.Fatal("accepted a stale generation")
	}
	events, _, err := repo.DocumentSyncHistory(ctx, document.ID, 0)
	if err != nil || len(events) != 2 {
		t.Fatalf("expected only successful writes in history: %v (%v)", events, err)
	}
	if _, err := database.ExecContext(ctx, "DELETE FROM comment_document WHERE id = ?", document.ID); err != nil {
		t.Fatal(err)
	}
	events, _, err = repo.DocumentSyncHistory(ctx, document.ID, 0)
	if err != nil || len(events) != 0 {
		t.Fatalf("expected deleting the document to remove its history: %v (%v)", events, err)
	}
}
