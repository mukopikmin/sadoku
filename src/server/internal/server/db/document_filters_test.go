package db

import (
	"database/sql"
	"path/filepath"
	"testing"
)

func TestDocumentFiltersUpgradePreservesExistingTags(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "sadoku.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	schema := func(database *sql.DB) string {
		t.Helper()
		var value string
		if err := database.QueryRowContext(ctx, `SELECT group_concat(sql, ';') FROM (
			SELECT sql FROM sqlite_schema WHERE tbl_name IN ('document_filter','document_filter_tag')
			AND sql IS NOT NULL ORDER BY name)`).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	fresh := schema(database)
	for _, statement := range []string{
		"DROP TABLE document_filter_tag",
		"DROP TABLE document_filter",
		"DELETE FROM schema_migration WHERE version='0023'",
		`INSERT INTO comment_document(id,file_path,created_at,updated_at)
			VALUES(1,'guide.md','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`,
		`INSERT INTO document_tag(id,name,background_color,created_at,updated_at)
			VALUES(2,'Review','#123456','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`,
		"INSERT INTO document_tag_link(document_id,tag_id) VALUES(1,2)",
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
		if actual := schema(upgraded); actual != fresh {
			t.Fatalf("upgraded schema differs from fresh schema: %s", actual)
		}
		var tagName string
		if err := upgraded.QueryRowContext(ctx, `SELECT name FROM document_tag t
			JOIN document_tag_link l ON l.tag_id=t.id WHERE l.document_id=1 AND t.id=2`).Scan(&tagName); err != nil || tagName != "Review" {
			t.Fatalf("existing tag link: %q, %v", tagName, err)
		}
		if err := upgraded.Close(); err != nil {
			t.Fatal(err)
		}
	}
}
