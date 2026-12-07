package db

import (
	"database/sql"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestDocumentSyncRecordsMigrationPreservesVerifiedState(t *testing.T) {
	path := filepath.Join(t.TempDir(), "prerelease.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	execute := func(database *sql.DB, statement string) {
		t.Helper()
		if _, err := database.ExecContext(t.Context(), statement); err != nil {
			t.Fatal(err)
		}
	}
	execute(database, "DROP TABLE document_sync")
	execute(database, "DELETE FROM schema_migration WHERE version='0022'")
	var additions []migration
	if err := json.Unmarshal(current, &additions); err != nil {
		t.Fatal(err)
	}
	for _, m := range additions {
		if m.Version == "0020" || m.Version == "0021" {
			for _, statement := range m.Statements {
				execute(database, statement)
			}
		}
	}
	execute(database, `INSERT INTO comment_document(id,file_path,created_at,updated_at)
		VALUES(1,'source.md','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`)
	execute(database, `INSERT INTO document_sync
		(id,document_id,service,target,destination_id,source_hash,destination_hash,synced_at,generation)
		VALUES(9,1,'google-docs','new:folder','doc','source-hash','dest-hash','2026-01-01T00:00:00.000Z',6)`)
	execute(database, `INSERT INTO document_sync
		(id,document_id,service,target,destination_id,generation,pending_token,pending_source_hash,pending_since)
		VALUES(10,1,'notion','new:parent','page',1,'pending','next-hash','2026-01-01T00:00:00.000Z')`)
	execute(database, "UPDATE sqlite_sequence SET seq=20 WHERE name='document_sync'")
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}

	if reopened, err := Open(path); err == nil || !strings.Contains(err.Error(), "resolve_pre_release_sync_operations") {
		if reopened != nil {
			_ = reopened.Close()
		}
		t.Fatalf("expected the unresolved operation to block upgrade: %v", err)
	}
	old, err := sql.Open("sqlite3", path)
	if err != nil {
		t.Fatal(err)
	}
	var token, hash string
	if err := old.QueryRowContext(t.Context(), "SELECT pending_token FROM document_sync WHERE id=10").Scan(&token); err != nil || token != "pending" {
		t.Fatalf("failed migration lost the pending operation: %s, %v", token, err)
	}
	if err := old.QueryRowContext(t.Context(), "SELECT destination_hash FROM document_sync WHERE id=9").Scan(&hash); err != nil || hash != "dest-hash" {
		t.Fatalf("failed migration lost the verified record: %s, %v", hash, err)
	}
	// Simulate resolving the unfinished operation with the prerelease build.
	execute(old, `UPDATE document_sync SET source_hash=pending_source_hash, destination_hash='page-hash',
		synced_at='2026-01-01T00:00:00.000Z', pending_token=NULL, pending_source_hash=NULL, pending_since=NULL WHERE id=10`)
	if err := old.Close(); err != nil {
		t.Fatal(err)
	}

	for range 2 {
		upgraded, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		var destination, sourceHash string
		var generation, sequence, count int
		err = upgraded.QueryRowContext(t.Context(), "SELECT destination_id, source_hash, generation FROM document_sync WHERE id=9").
			Scan(&destination, &sourceHash, &generation)
		if err != nil || destination != "doc" || sourceHash != "source-hash" || generation != 6 {
			t.Fatalf("wrong verified record: %q %q %d %v", destination, sourceHash, generation, err)
		}
		if err := upgraded.QueryRowContext(t.Context(), "SELECT destination_hash FROM document_sync WHERE id=10").Scan(&hash); err != nil || hash != "page-hash" {
			t.Fatalf("resolved operation lost its verified record: %q, %v", hash, err)
		}
		if err := upgraded.QueryRowContext(t.Context(), "SELECT seq FROM sqlite_sequence WHERE name='document_sync'").Scan(&sequence); err != nil || sequence != 20 {
			t.Fatalf("wrong ID sequence: %d, %v", sequence, err)
		}
		if err := upgraded.QueryRowContext(t.Context(), "SELECT count(*) FROM pragma_table_info('document_sync')").Scan(&count); err != nil || count != 9 {
			t.Fatalf("unexpected legacy columns: %d, %v", count, err)
		}
		if err := upgraded.Close(); err != nil {
			t.Fatal(err)
		}
	}
}
