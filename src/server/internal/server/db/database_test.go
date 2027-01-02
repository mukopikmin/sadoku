package db

import (
	"compress/gzip"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
)

const expectedMigrationCount = 23

func TestOpenContextHonorsCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	path := filepath.Join(t.TempDir(), "comments.sqlite3")
	database, err := OpenContext(ctx, path)
	if database != nil {
		_ = database.Close()
		t.Fatal("canceled initialization returned a database")
	}
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("initialization error = %v, want cancellation", err)
	}
	database, err = OpenContext(t.Context(), path)
	if err != nil {
		t.Fatalf("initialization after cancellation: %v", err)
	}
	defer func() { _ = database.Close() }()
}

func TestOpenPreservesLiteralDatabasePaths(t *testing.T) {
	names := []string{"comments # % 日本語.sqlite3"}
	if runtime.GOOS != "windows" {
		names = append(names, "comments ? query.sqlite3")
	}
	t.Chdir(t.TempDir())
	for _, name := range names {
		t.Run(name, func(t *testing.T) {
			path := filepath.Join("nested", name)
			database, err := Open(path)
			if err != nil {
				t.Fatal(err)
			}
			if err = database.Close(); err != nil {
				t.Fatal(err)
			}
			if _, err = os.Stat(path); err != nil {
				t.Fatalf("database was not created at its literal path: %v", err)
			}
			database, err = Open(path)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = database.Close() }()
			var count int
			if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM schema_migration").Scan(&count); err != nil || count != expectedMigrationCount {
				t.Fatalf("reopened database migrations: %d, %v", count, err)
			}
		})
	}
}

func TestReplacementConnectionsPreserveConstraints(t *testing.T) {
	database, err := Open(filepath.Join(t.TempDir(), "app.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	// Force each operation to use a new connection instead of the one that ran
	// migrations. Foreign keys and busy handling must survive pool replacement.
	database.SetMaxIdleConns(0)
	var timeout int
	if err = database.QueryRowContext(t.Context(), "PRAGMA busy_timeout").Scan(&timeout); err != nil || timeout != 5000 {
		t.Fatalf("replacement connection busy timeout: %d, %v", timeout, err)
	}
	if _, err = database.ExecContext(t.Context(), "INSERT INTO document_instruction(document_id,content,created_at,updated_at) VALUES(999,'orphan',?,?)", Now(), Now()); err == nil {
		t.Fatal("replacement connection accepted an orphan instruction")
	}
	if _, err = database.ExecContext(t.Context(), "INSERT INTO comment_document(id,file_path,created_at,updated_at) VALUES(1,'doc.md',?,?)", Now(), Now()); err != nil {
		t.Fatal(err)
	}
	if _, err = database.ExecContext(t.Context(), "INSERT INTO document_instruction(document_id,content,created_at,updated_at) VALUES(1,'instruction',?,?)", Now(), Now()); err != nil {
		t.Fatal(err)
	}
	if _, err = database.ExecContext(t.Context(), "DELETE FROM comment_document WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM document_instruction").Scan(&count); err != nil || count != 0 {
		t.Fatalf("replacement connection did not cascade deletion: %d, %v", count, err)
	}
}

func TestOpenDatabaseWrittenByWasmDriver(t *testing.T) {
	fixture, err := os.Open("testdata/wasm.sqlite3.gz")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = fixture.Close() }()
	reader, err := gzip.NewReader(fixture)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = reader.Close() }()
	data, err := io.ReadAll(reader)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "legacy.sqlite3")
	if err = os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	for attempt := range 2 {
		database, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = database.Close() }()
		var count int
		if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM schema_migration WHERE state='applied'").Scan(&count); err != nil || count != expectedMigrationCount {
			t.Fatalf("legacy migrations: %d, %v", count, err)
		}
		var sourceText, sourceHash string
		if err := database.QueryRowContext(t.Context(), "SELECT source_text,source_hash FROM comment WHERE id=1").Scan(&sourceText, &sourceHash); err != nil || sourceText != "" || sourceHash != "" {
			t.Fatalf("legacy source placeholders: %q %q %v", sourceText, sourceHash, err)
		}
		want := []string{"legacy.md", "WASM 文書", "既存のコメント", "返信", "# 保存済み", "指示", "メモリー", "タグ"}
		if attempt == 1 {
			want[2] = "CGO で更新"
		}
		got := make([]string, len(want))
		dest := make([]any, len(got))
		for i := range got {
			dest[i] = &got[i]
		}
		err = database.QueryRowContext(t.Context(), `SELECT d.file_path,d.title,c.body,r.body,v.markdown,i.content,m.content,t.name
			FROM comment_document d
			JOIN comment c ON c.document_id=d.id
			JOIN comment_reply r ON r.comment_id=c.id
			JOIN document_revision v ON v.id=d.source_revision_id
			JOIN document_instruction i ON i.document_id=d.id
			JOIN document_memory m ON m.document_id=d.id
			JOIN document_tag_link l ON l.document_id=d.id
			JOIN document_tag t ON t.id=l.tag_id`).Scan(dest...)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Fatalf("legacy data: %q, %v; want %q", got, err, want)
		}
		if _, err = database.ExecContext(t.Context(), "UPDATE comment SET body='CGO で更新' WHERE id=1"); err != nil {
			t.Fatal(err)
		}
		var integrity string
		if err = database.QueryRowContext(t.Context(), "PRAGMA integrity_check").Scan(&integrity); err != nil || integrity != "ok" {
			t.Fatalf("legacy database integrity: %q, %v", integrity, err)
		}
		if err = database.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestMigrationCompatibility(t *testing.T) {
	path := filepath.Join(t.TempDir(), "app.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	var count int
	if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM schema_migration WHERE state='applied'").Scan(&count); err != nil || count != expectedMigrationCount {
		t.Fatalf("migration count %d: %v", count, err)
	}
	_, err = database.ExecContext(t.Context(), "INSERT INTO comment_document(file_path,created_at,updated_at,title) VALUES('old.md',?,?,'Old title')", Now(), Now())
	if err != nil {
		t.Fatal(err)
	}
	_ = database.Close()
	database, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	var title string
	if err = database.QueryRowContext(t.Context(), "SELECT title FROM comment_document").Scan(&title); err != nil || title != "Old title" {
		t.Fatalf("lost existing document: %q %v", title, err)
	}
	if _, err = database.ExecContext(t.Context(), "UPDATE schema_migration SET checksum='changed' WHERE version='0001'"); err != nil {
		t.Fatal(err)
	}
	if err = Migrate(database); err == nil {
		t.Fatal("accepted edited migration")
	}
}

func TestOriginalMigrationsRetainTheirChecksums(t *testing.T) {
	var migrations []migration
	if err := json.Unmarshal(legacy, &migrations); err != nil {
		t.Fatal(err)
	}
	var additions []migration
	if err := json.Unmarshal(current, &additions); err != nil {
		t.Fatal(err)
	}
	migrations = append(migrations, additions...)
	for _, m := range migrations {
		source := strings.Join(m.Statements, ";\n")
		// Version 0007 originally hashed this explicit description rather than
		// its executable statements. Keep that historical checksum verbatim.
		if m.Version == "0007" {
			source = `CREATE TABLE document_tag (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL CHECK (created_at GLOB '????-??-??T??:??:??.???Z'), updated_at TEXT NOT NULL CHECK (updated_at GLOB '????-??-??T??:??:??.???Z')); CREATE TABLE document_tag_link (document_id INTEGER NOT NULL, tag_id INTEGER NOT NULL, PRIMARY KEY (document_id, tag_id));`
		}
		actual := fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(source)))
		if actual != m.Checksum {
			t.Errorf("migration %s changed: %s != %s", m.Version, actual, m.Checksum)
		}
	}
}

func TestFailedMigrationBatchRollsBackAndCanBeRetried(t *testing.T) {
	database, err := sql.Open("sqlite3", filepath.Join(t.TempDir(), "app.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	database.SetMaxOpenConns(1)
	// A pre-existing table makes migration 0006 fail after earlier versions ran.
	if _, err = database.ExecContext(t.Context(), "CREATE TABLE document_instruction (sentinel TEXT); INSERT INTO document_instruction VALUES ('preserved')"); err != nil {
		t.Fatal(err)
	}
	if err = Migrate(database); err == nil || !strings.Contains(err.Error(), "migration 0006") {
		t.Fatalf("expected migration 0006 failure: %v", err)
	}
	var count int
	if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM schema_migration").Scan(&count); err != nil || count != 0 {
		t.Fatalf("failed batch left migration records: %d, %v", count, err)
	}
	if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM sqlite_master WHERE name='comment_document'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("failed batch left schema changes: %d, %v", count, err)
	}
	var sentinel string
	if err = database.QueryRowContext(t.Context(), "SELECT sentinel FROM document_instruction").Scan(&sentinel); err != nil || sentinel != "preserved" {
		t.Fatalf("failed batch changed existing data: %q, %v", sentinel, err)
	}
	if _, err = database.ExecContext(t.Context(), "DROP TABLE document_instruction"); err != nil {
		t.Fatal(err)
	}
	if err = Migrate(database); err != nil {
		t.Fatalf("retry after removing the conflict: %v", err)
	}
	if err = database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM schema_migration WHERE state='applied'").Scan(&count); err != nil || count != expectedMigrationCount {
		t.Fatalf("retried migrations: %d, %v", count, err)
	}
}

func TestUpgradeAddsGlobalInstructionsWithoutMovingDocumentContext(t *testing.T) {
	path := filepath.Join(t.TempDir(), "existing.sqlite3")
	database, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	// Reproduce the schema and ledger immediately before global instructions.
	for _, statement := range []string{
		"DROP INDEX idx_document_instruction_singleton",
		"DELETE FROM schema_migration WHERE version='0014'",
		"DROP TABLE global_instruction",
		"DELETE FROM schema_migration WHERE version='0013'",
		"INSERT INTO comment_document(id,file_path,created_at,updated_at) VALUES(1,'doc.md','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')",
		"INSERT INTO document_instruction(document_id,content,created_at,updated_at) VALUES(1,'Local instruction','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')",
		"INSERT INTO document_memory(document_id,content,created_at,updated_at) VALUES(1,'Local memory','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')",
	} {
		if _, err := database.ExecContext(t.Context(), statement); err != nil {
			_ = database.Close()
			t.Fatal(err)
		}
	}
	_ = database.Close()
	database, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	for table, expected := range map[string]string{"document_instruction": "Local instruction", "document_memory": "Local memory"} {
		var content string
		if err := database.QueryRowContext(t.Context(), "SELECT content FROM "+table+" WHERE document_id=1").Scan(&content); err != nil || content != expected {
			t.Fatalf("%s: %q %v", table, content, err)
		}
	}
	var count int
	if err := database.QueryRowContext(t.Context(), "SELECT COUNT(*) FROM global_instruction").Scan(&count); err != nil || count != 0 {
		t.Fatalf("global instructions: %d %v", count, err)
	}
}

func TestMigrationLedgerRejectsInterruptedOrUnknownHistory(t *testing.T) {
	for _, test := range []struct{ name, statement string }{
		{"failed", `UPDATE schema_migration SET state='failed' WHERE version='0001'`},
		{"running", `UPDATE schema_migration SET state='running' WHERE version='0001'`},
		{"unknown", `UPDATE schema_migration SET version='9999' WHERE version='0001'`},
	} {
		t.Run(test.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "app.sqlite3")
			database, err := Open(path)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = database.ExecContext(t.Context(), test.statement); err != nil {
				_ = database.Close()
				t.Fatal(err)
			}
			_ = database.Close()
			if reopened, err := Open(path); err == nil {
				_ = reopened.Close()
				t.Fatal("opened a database with invalid migration history")
			}
		})
	}
}
func TestUpgradeLegacySnapshots(t *testing.T) {
	database, err := Open(filepath.Join(t.TempDir(), "old.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	// Recreate a pre-0012 database using the original, immutable statements.
	for _, table := range []string{"document_filter_tag", "document_filter", "document_sync", "document_sync_history", "markdown_table_column_width", "markdown_table_layout", "global_instruction", "comment_reply", "comment", "document_tag_link", "document_tag", "document_memory", "document_instruction", "comment_document", "document_revision", "schema_migration"} {
		if _, err = database.ExecContext(t.Context(), "DROP TABLE "+table); err != nil {
			t.Fatal(err)
		}
	}
	var migrations []migration
	if err = json.Unmarshal(legacy, &migrations); err != nil {
		t.Fatal(err)
	}
	for _, m := range migrations[:11] {
		for _, statement := range m.Statements {
			if _, err = database.ExecContext(t.Context(), statement); err != nil {
				t.Fatal(err)
			}
		}
	}
	_, err = database.ExecContext(t.Context(), "INSERT INTO comment_document(file_path,created_at,updated_at,source_snapshot,previous_source_snapshot) VALUES('old.md',?,?,'new','old')", Now(), Now())
	if err != nil {
		t.Fatal(err)
	}
	_, err = database.ExecContext(t.Context(), `CREATE TABLE schema_migration(version TEXT PRIMARY KEY,name TEXT,checksum TEXT,state TEXT,started_at TEXT,finished_at TEXT,error_message TEXT)`)
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range migrations[:11] {
		if _, err = database.ExecContext(t.Context(), "INSERT INTO schema_migration VALUES(?,?,?,'applied',?,?,NULL)", m.Version, m.Name, m.Checksum, Now(), Now()); err != nil {
			t.Fatal(err)
		}
	}
	if err = Migrate(database); err != nil {
		t.Fatal(err)
	}
	var current, previous string
	err = database.QueryRowContext(t.Context(), `SELECT (SELECT markdown FROM document_revision WHERE id=source_revision_id),(SELECT markdown FROM document_revision WHERE id=previous_source_revision_id) FROM comment_document`).Scan(&current, &previous)
	if err != nil || current != "new" || previous != "old" {
		t.Fatalf("snapshots: %q %q %v", current, previous, err)
	}
}
