package repository

import (
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func TestNotesAreScopedToTheirDocument(t *testing.T) {
	r := testRepository(t)
	one, err := r.Ensure(t.Context(), "one.md")
	if err != nil {
		t.Fatal(err)
	}
	two, err := r.Ensure(t.Context(), "two.md")
	if err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"instruction", "memory"} {
		note, err := r.SaveNote(t.Context(), kind, model.Note{DocumentID: one.ID, Content: "first"})
		if err != nil {
			t.Fatal(err)
		}
		if _, err = r.SaveNote(t.Context(), kind, model.Note{ID: note.ID, DocumentID: two.ID, Content: "wrong document"}); err == nil {
			t.Fatal("updated another document's note")
		}
		if err = r.DeleteNote(t.Context(), kind, two.ID, note.ID); err == nil {
			t.Fatal("deleted another document's note")
		}
		updated, err := r.SaveNote(t.Context(), kind, model.Note{ID: note.ID, DocumentID: one.ID, Content: "second"})
		if err != nil || updated.CreatedAt != note.CreatedAt || updated.Content != "second" {
			t.Fatalf("updated note: %+v %v", updated, err)
		}
		if err = r.DeleteNote(t.Context(), kind, one.ID, note.ID); err != nil {
			t.Fatal(err)
		}
		notes, err := r.Notes(t.Context(), kind, one.ID)
		if err != nil || len(notes) != 0 {
			t.Fatal("note deletion failed", err)
		}
	}
}
