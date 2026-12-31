package api

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/session"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func TestInvokeCancelsWhileWaitingForDatabaseConnection(t *testing.T) {
	database, err := db.Open(filepath.Join(t.TempDir(), "db.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	repo := &repository.Repository{DB: database}
	conn, err := repo.DB.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	s := &Service{Statistics: repo.Statistics}
	ctx, cancel := context.WithTimeout(t.Context(), 100*time.Millisecond)
	defer cancel()
	done := make(chan error, 1)
	go func() {
		_, err := s.Invoke(ctx, "GetStatistics", Input{})
		done <- err
	}()
	select {
	case err := <-done:
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("operation error = %v, want expired deadline", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("canceled operation kept waiting for the database connection")
	}
}

func TestGlobalOperationsWithoutPreview(t *testing.T) {
	database, err := db.Open(filepath.Join(t.TempDir(), "db.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	repo := &repository.Repository{DB: database}
	service := &Service{Tags: usecase.NewTags(repo), GlobalInstructions: usecase.NewGlobalInstructions(repo)}
	ctx := t.Context()
	tag, err := service.Tags.Create(ctx, "Review")
	if err != nil {
		t.Fatal(err)
	}
	invoke := func(op string, in Input) any {
		t.Helper()
		result, err := service.Invoke(ctx, op, in)
		if err != nil {
			t.Fatalf("%s: %v", op, err)
		}
		return result
	}
	invoke("UpdateTag", Input{ID: ID(tag.ID), Name: "Reviewed", BackgroundColor: "#abcdef"})
	tags := invoke("ListTags", Input{}).(map[string]any)["tags"].([]model.Tag)
	if len(tags) != 1 || tags[0].Name != "Reviewed" {
		t.Fatalf("tags: %+v", tags)
	}
	invoke("DeleteTag", Input{ID: ID(tag.ID)})
	instruction := invoke("CreateGlobalInstruction", Input{Content: "Check examples"}).(model.Note)
	invoke("UpdateGlobalInstruction", Input{InstructionID: ID(instruction.ID), Content: "Check links"})
	notes := invoke("ListGlobalInstructions", Input{}).(map[string]any)["instructions"].([]model.Note)
	if len(notes) != 1 || notes[0].Content != "Check links" {
		t.Fatalf("instructions: %+v", notes)
	}
	invoke("DeleteGlobalInstruction", Input{InstructionID: ID(instruction.ID)})
}

func TestDocumentOperationsRequirePreviewMembership(t *testing.T) {
	service := &Service{Session: &session.Session{}}
	for _, op := range []string{"ListInstructions", "CreateInstruction", "UpdateInstruction", "DeleteInstruction", "ListMemories", "DeleteMemory", "ReplaceDocumentTags"} {
		t.Run(op, func(t *testing.T) {
			_, err := service.Invoke(t.Context(), op, Input{DocumentID: 1, Content: "Example", InstructionID: 1, MemoryID: 1})
			var failure *usecase.Failure
			if !errors.As(err, &failure) || failure.Kind != "not_found" || failure.Message != "Document not found." {
				t.Fatalf("expected document rejection, got %v", err)
			}
		})
	}
}
