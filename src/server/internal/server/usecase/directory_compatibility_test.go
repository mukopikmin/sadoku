package usecase_test

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func directoryRepository(t *testing.T) *repository.Repository {
	t.Helper()
	path := filepath.Join(t.TempDir(), "db.sqlite3")
	database, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return &repository.Repository{DB: database, Path: path}
}

func TestLegacyDirectoryOrderAndRegistration(t *testing.T) {
	type document struct {
		ID   int64
		Path string
	}
	var fixture struct {
		Reference            string
		Files, Registration  []string
		Initial, AfterCreate []document
	}
	data, err := os.ReadFile("testdata/legacy_directory.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	if fixture.Reference != "368b47eb1ae18a84d428ce4367d25cb815584968" {
		t.Fatal("unknown directory reference")
	}
	root := t.TempDir()
	for _, name := range fixture.Files {
		p := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("# Document"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	repo := directoryRepository(t)
	settings := config.Defaults()
	settings.MaxFiles = 100
	s, err := usecase.NewSession(context.Background(), root, usecase.SessionRepositories{Documents: repo, Revisions: repo}, settings)
	if err != nil {
		t.Fatal(err)
	}
	s.Prepare(context.Background(), settings)
	check := func(want []document) {
		t.Helper()
		got := []document{}
		for _, d := range s.Documents {
			got = append(got, document{d.ID, d.RelativePath})
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("directory order/IDs: %+v; want %+v", got, want)
		}
	}
	check(fixture.Initial)
	stored, err := repo.Documents(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	registered := []string{}
	for _, d := range stored {
		rel, _ := filepath.Rel(root, d.FilePath)
		registered = append(registered, filepath.ToSlash(rel))
	}
	if !reflect.DeepEqual(registered, fixture.Registration) {
		t.Fatalf("registered: %v; want %v", registered, fixture.Registration)
	}
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	if _, err = s.CreateDocument(context.Background(), "", "Added", ""); err != nil {
		t.Fatal(err)
	}
	check(fixture.AfterCreate)
}

func TestDirectoryLimitUsesFilesystemEnumeration(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"z.md", "middle.md", "a.md", "last.md", "B.md"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("# Title"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	directory, err := os.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := directory.ReadDir(-1)
	_ = directory.Close()
	if err != nil {
		t.Fatal(err)
	}
	expected := []string{entries[0].Name(), entries[1].Name()}
	sort.Strings(expected)
	settings := config.Defaults()
	settings.MaxFiles = 2
	repo := directoryRepository(t)
	s, err := usecase.NewSession(context.Background(), root, usecase.SessionRepositories{Documents: repo, Revisions: repo}, settings)
	if err != nil {
		t.Fatal(err)
	}
	s.Prepare(context.Background(), settings)
	got := []string{}
	for _, d := range s.Documents {
		got = append(got, d.RelativePath)
	}
	sort.Strings(got)
	if !reflect.DeepEqual(got, expected) {
		names := []string{}
		for _, entry := range entries {
			names = append(names, entry.Name())
		}
		t.Fatalf("selected %v; want first native entries %v (enumeration %s)", got, expected, strings.Join(names, ","))
	}
}
