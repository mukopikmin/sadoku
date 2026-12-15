package db

import (
	"database/sql"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestUpgradeAddsSyncRecordsToExistingDatabase(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "sadoku.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	tableSchema := func(database *sql.DB) string {
		t.Helper()
		var schema string
		if err := database.QueryRowContext(ctx, "SELECT sql FROM sqlite_schema WHERE name='document_sync'").Scan(&schema); err != nil {
			t.Fatal(err)
		}
		return schema
	}
	freshSchema := tableSchema(database)
	for _, statement := range []string{
		"DROP TABLE document_sync",
		"DROP TABLE document_sync_history",
		"DELETE FROM schema_migration WHERE version IN ('0020','0021','0022')",
		`INSERT INTO comment_document(id,file_path,title,created_at,updated_at)
			VALUES(1,'source.md','Existing title','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`,
	} {
		if _, err := database.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}

	for range 2 {
		upgraded, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		if schema := tableSchema(upgraded); schema != freshSchema {
			t.Fatalf("upgraded schema differs from fresh schema: %s", schema)
		}
		var count int
		if err := upgraded.QueryRowContext(ctx, "SELECT COUNT(*) FROM document_sync").Scan(&count); err != nil || count != 0 {
			t.Fatalf("unexpected sync history: %d, %v", count, err)
		}
		var filePath, title string
		if err := upgraded.QueryRowContext(ctx, "SELECT file_path,title FROM comment_document WHERE id=1").
			Scan(&filePath, &title); err != nil || filePath != "source.md" || title != "Existing title" {
			t.Fatalf("lost existing document: %q, %q, %v", filePath, title, err)
		}
		if err := upgraded.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestUpgradeReplacesSyncRecordsWithURLs(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "sadoku.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	const timestamp = "2026-01-01T00:00:00.000Z"
	schema := func(database *sql.DB) string {
		t.Helper()
		var value string
		if err := database.QueryRowContext(ctx, `SELECT group_concat(sql, ';') FROM (
			SELECT sql FROM sqlite_schema WHERE tbl_name='document_sync'
			AND sql IS NOT NULL ORDER BY name)`).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	freshSchema := schema(database)
	var columns string
	if err := database.QueryRowContext(ctx, `SELECT group_concat(name, ',') FROM (
		SELECT name FROM pragma_table_info('document_sync') ORDER BY cid)`).Scan(&columns); err != nil ||
		columns != "id,document_id,url,source_hash,destination_hash,synced_at,generation" {
		t.Fatalf("unexpected sync columns: %q %v", columns, err)
	}
	var migrations []migration
	if err := json.Unmarshal(current, &migrations); err != nil {
		t.Fatal(err)
	}
	var previous migration
	for _, m := range migrations {
		if m.Version == "0020" {
			previous = m
			break
		}
	}
	for _, statement := range []string{
		"DROP TABLE document_sync",
		"DROP TABLE document_sync_history",
		"DELETE FROM schema_migration WHERE version IN ('0020','0021','0022')",
	} {
		if _, err := database.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	if err := applyMigration(database, previous); err != nil {
		t.Fatal(err)
	}
	if _, err := database.ExecContext(ctx, `INSERT INTO comment_document(id,file_path,title,created_at,updated_at) VALUES(1,'source.md','Existing document',?,?)`, timestamp, timestamp); err != nil {
		t.Fatal(err)
	}
	if _, err := database.ExecContext(ctx, `INSERT INTO document_revision(id,document_id,markdown) VALUES(5,1,'Saved Markdown')`); err != nil {
		t.Fatal(err)
	}
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}
	raw, err := sql.Open("sqlite3", path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = raw.Close() })
	if _, err := raw.ExecContext(ctx, `INSERT INTO document_sync VALUES
		(41,1,'known-service','new:parent','remote-id','source-hash','saved-hash',?,3),
		(99,1,'another-service','id:removed','removed','removed','removed',?,1)`, timestamp, timestamp); err != nil {
		t.Fatal(err)
	}
	if _, err := raw.ExecContext(ctx, "DELETE FROM document_sync WHERE id=99"); err != nil {
		t.Fatal(err)
	}
	// Fail at the final index creation to exercise rollback of the table swap.
	if _, err := raw.ExecContext(ctx, "CREATE INDEX idx_document_sync_document_id ON comment_document(file_path)"); err != nil {
		t.Fatal(err)
	}
	if failed, err := Open(path); err == nil {
		_ = failed.Close()
		t.Fatal("upgraded with a conflicting index")
	} else if !strings.Contains(err.Error(), "idx_document_sync_document_id") {
		t.Fatalf("unexpected upgrade failure: %v", err)
	}
	var legacyID, applied int
	if err := raw.QueryRowContext(ctx, "SELECT id FROM document_sync WHERE destination_id='remote-id'").Scan(&legacyID); err != nil || legacyID != 41 {
		t.Fatalf("failed upgrade lost original row: %d %v", legacyID, err)
	}
	if err := raw.QueryRowContext(ctx, "SELECT count(*) FROM schema_migration WHERE version='0021'").Scan(&applied); err != nil || applied != 0 {
		t.Fatalf("failed upgrade changed the ledger: %d %v", applied, err)
	}
	if _, err := raw.ExecContext(ctx, "DROP INDEX idx_document_sync_document_id"); err != nil {
		t.Fatal(err)
	}
	for attempt := range 2 {
		upgraded, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = upgraded.Close() })
		if value := schema(upgraded); value != freshSchema {
			t.Fatalf("upgraded schema differs from fresh schema: %s", value)
		}
		var tables int
		if err := upgraded.QueryRowContext(ctx, "SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN ('document_sync','document_sync_new')").Scan(&tables); err != nil || tables != 1 {
			t.Fatalf("expected only the URL-based sync table: %d %v", tables, err)
		}
		var title, markdown string
		if err := upgraded.QueryRowContext(ctx, `SELECT d.title,r.markdown FROM comment_document d
			JOIN document_revision r ON r.document_id=d.id WHERE d.id=1 AND r.id=5`).Scan(&title, &markdown); err != nil ||
			title != "Existing document" || markdown != "Saved Markdown" {
			t.Fatalf("migration changed the source document or its revision: %q %q %v", title, markdown, err)
		}
		var id int
		if attempt == 0 {
			var count int
			if err := upgraded.QueryRowContext(ctx, "SELECT count(*) FROM document_sync").Scan(&count); err != nil || count != 0 {
				t.Fatalf("old sync records were carried forward: %d %v", count, err)
			}
			if err := upgraded.QueryRowContext(ctx, `INSERT INTO document_sync (document_id,url,source_hash,destination_hash,synced_at,generation)
				VALUES (1,'https://example.org/doc','source','destination',?,1) RETURNING id`, timestamp).
				Scan(&id); err != nil || id <= 99 {
				t.Fatalf("reused an old sync record ID: %d %v", id, err)
			}
		} else if err := upgraded.QueryRowContext(ctx, "SELECT id FROM document_sync WHERE url='https://example.org/doc'").Scan(&id); err != nil || id <= 99 {
			t.Fatalf("reopen lost the URL-based record: %d %v", id, err)
		}
		if err := upgraded.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestUpgradeBackfillsDocumentSyncHistoryOnce(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "sadoku.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	historySchema := func(db *sql.DB) string {
		t.Helper()
		var schema string
		if err := db.QueryRowContext(ctx, `SELECT group_concat(sql, ';') FROM (
			SELECT sql FROM sqlite_schema
			WHERE tbl_name = 'document_sync_history' OR name IN ('record_document_sync_add', 'record_document_sync_update')
			ORDER BY name
		)`).Scan(&schema); err != nil {
			t.Fatal(err)
		}
		return schema
	}
	freshSchema := historySchema(database)
	for _, statement := range []string{
		"DROP TRIGGER record_document_sync_add",
		"DROP TRIGGER record_document_sync_update",
		"DROP TABLE document_sync_history",
		"DELETE FROM schema_migration WHERE version = '0022'",
		`INSERT INTO comment_document (id, file_path, created_at, updated_at)
			VALUES (1, 'example.md', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
		`INSERT INTO document_sync (id, document_id, url, source_hash, destination_hash, synced_at, generation)
			VALUES (41, 1, 'https://example.org/doc', 'saved-source', 'saved-destination', '2026-01-02T00:00:00.000Z', 7)`,
		"CREATE TABLE idx_document_sync_history_document_time (collision INTEGER)",
	} {
		if _, err := database.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	// A failed migration leaves the original sync record and allows retry.
	if err := Migrate(database); err == nil || !strings.Contains(err.Error(), "idx_document_sync_history_document_time") {
		t.Fatalf("expected the index creation to fail, got %v", err)
	}
	var count int
	if err := database.QueryRowContext(ctx, "SELECT count(*) FROM sqlite_schema WHERE name = 'document_sync_history'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("failed migration left a history table: %d (%v)", count, err)
	}
	if _, err := database.ExecContext(ctx, "DROP TABLE idx_document_sync_history_document_time"); err != nil {
		t.Fatal(err)
	}
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		upgraded, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = upgraded.Close() })
		if schema := historySchema(upgraded); schema != freshSchema {
			t.Fatalf("upgraded schema differs from fresh schema: %s", schema)
		}
		var documentID, generation int
		var url, syncedAt, source, destination string
		err = upgraded.QueryRowContext(ctx, `SELECT h.document_id, h.url, h.synced_at, s.source_hash, s.destination_hash, s.generation
			FROM document_sync_history h JOIN document_sync s USING (document_id, url) WHERE s.id = 41`).
			Scan(&documentID, &url, &syncedAt, &source, &destination, &generation)
		if err != nil || documentID != 1 || url != "https://example.org/doc" || syncedAt != "2026-01-02T00:00:00.000Z" ||
			source != "saved-source" || destination != "saved-destination" || generation != 7 {
			t.Fatalf("history or baseline changed: %d %q %q %q %q %d (%v)", documentID, url, syncedAt, source, destination, generation, err)
		}
		if err := upgraded.QueryRowContext(ctx, "SELECT count(*) FROM document_sync_history").Scan(&count); err != nil || count != 1 {
			t.Fatalf("expected one backfilled row: %d (%v)", count, err)
		}
		if err := upgraded.Close(); err != nil {
			t.Fatal(err)
		}
	}
}
