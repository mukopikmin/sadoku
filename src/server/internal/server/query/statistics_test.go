package query_test

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/query"
	"github.com/mukopikmin/sadoku/internal/server/repository"
)

func TestStatisticsUsesTheFileOpenedBySQLite(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.sqlite3")
	database, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	stats, err := query.New(database).Statistics(t.Context(), true)
	if err != nil || stats.DatabaseSize == nil || *stats.DatabaseSize != info.Size() {
		t.Fatalf("statistics for the open database file = %+v, %v", stats, err)
	}
}

func TestStatisticsKeepsCountsWhenFileSizeIsUnavailable(t *testing.T) {
	database, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	database.SetMaxOpenConns(1)
	if err := db.Migrate(database); err != nil {
		t.Fatal(err)
	}
	r := &repository.Repository{DB: database}
	if _, err := r.Ensure(t.Context(), "document.md"); err != nil {
		t.Fatal(err)
	}
	stats, err := query.New(database).Statistics(t.Context(), true)
	if err != nil || stats.DocumentCount != 1 || stats.DatabaseSize != nil {
		t.Fatalf("statistics with missing file size = %+v, %v", stats, err)
	}
}
