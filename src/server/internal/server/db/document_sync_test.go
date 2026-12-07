package db

import (
	"database/sql"
	"path/filepath"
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
		"DELETE FROM schema_migration WHERE version='0020'",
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
