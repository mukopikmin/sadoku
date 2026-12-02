package repository

import (
	"path/filepath"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
)

func testRepository(t *testing.T) *Repository {
	t.Helper()
	path := filepath.Join(t.TempDir(), "test.sqlite3")
	database, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return &Repository{DB: database, Path: path}
}
