package repository

import (
	"path/filepath"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestSyncHistoryAndBaselineWritesRollBackTogether(t *testing.T) {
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
	exec := func(statement string) {
		t.Helper()
		if _, err := database.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	assertOriginalBaseline := func() {
		t.Helper()
		current, err := repo.DocumentSyncs(ctx, model.DocumentSyncFilter{DocumentID: document.ID})
		if err != nil || len(current) != 1 || current[0] != *baseline {
			t.Fatalf("failed write changed the baseline: %v (%v)", current, err)
		}
	}
	assertHistoryCount := func(want int) {
		t.Helper()
		var count int
		err := database.QueryRowContext(ctx, "SELECT count(*) FROM document_sync_history WHERE document_id = ?", document.ID).Scan(&count)
		if err != nil || count != want {
			t.Fatalf("history count = %d, want %d (%v)", count, want, err)
		}
	}

	exec(`CREATE TRIGGER fail_sync_history BEFORE INSERT ON document_sync_history
		BEGIN SELECT RAISE(ABORT, 'cannot write history'); END`)
	anotherDestination := *baseline
	anotherDestination.URL = "https://example.org/another"
	if _, err := repo.AddDocumentSync(ctx, anotherDestination); err == nil {
		t.Fatal("added a baseline despite the history write failure")
	}
	assertOriginalBaseline()
	assertHistoryCount(1)
	exec("DROP TRIGGER fail_sync_history")

	exec(`CREATE TRIGGER fail_sync_update BEFORE UPDATE ON document_sync
		BEGIN SELECT RAISE(ABORT, 'cannot update baseline'); END`)
	update := *baseline
	update.DestinationHash = "changed"
	if _, err := repo.UpdateDocumentSync(ctx, update); err == nil {
		t.Fatal("update succeeded despite the baseline write failure")
	}
	assertOriginalBaseline()
	assertHistoryCount(1)
	exec("DROP TRIGGER fail_sync_update")

	if _, err := repo.UpdateDocumentSync(ctx, update); err != nil {
		t.Fatalf("could not retry the same generation: %v", err)
	}
	if _, err := repo.UpdateDocumentSync(ctx, update); err == nil {
		t.Fatal("accepted a stale generation")
	}
	assertHistoryCount(2)
	if _, err := database.ExecContext(ctx, "DELETE FROM comment_document WHERE id = ?", document.ID); err != nil {
		t.Fatal(err)
	}
	assertHistoryCount(0)
}
