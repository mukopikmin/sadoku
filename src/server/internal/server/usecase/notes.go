package usecase

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

type NoteRepository interface {
	Notes(context.Context, string, int64) ([]model.Note, error)
	SaveNote(context.Context, string, model.Note) (model.Note, error)
	DeleteNote(context.Context, string, int64, int64) error
}

type GlobalInstructionRepository interface {
	GlobalInstructions(context.Context) ([]model.Note, error)
	SaveGlobalInstruction(context.Context, model.Note) (model.Note, error)
	DeleteGlobalInstruction(context.Context, int64) error
}

// DocumentNotes manages one kind of note for documents in the current preview or CLI.
type DocumentNotes struct {
	repo NoteRepository
	kind string
}

func NewMemories(repo NoteRepository) DocumentNotes {
	return DocumentNotes{repo: repo, kind: "memory"}
}

func NewDocumentInstructions(repo NoteRepository) DocumentNotes {
	return DocumentNotes{repo: repo, kind: "instruction"}
}

func (n DocumentNotes) List(ctx context.Context, documentID int64) ([]model.Note, error) {
	return n.repo.Notes(ctx, n.kind, documentID)
}

func (n DocumentNotes) Create(ctx context.Context, documentID int64, content string) (model.Note, error) {
	return n.save(ctx, model.Note{DocumentID: documentID, Content: content})
}

func (n DocumentNotes) Update(ctx context.Context, documentID, id int64, content string) (model.Note, error) {
	if PositiveID(id) != nil {
		return model.Note{}, Fail("not_found", noteName(n.kind)+" not found.")
	}
	return n.save(ctx, model.Note{ID: id, DocumentID: documentID, Content: content})
}

func (n DocumentNotes) save(ctx context.Context, note model.Note) (model.Note, error) {
	if err := model.ValidateNoteContent(note.Content); err != nil {
		return model.Note{}, noteFailure(n.kind, err)
	}
	saved, err := n.repo.SaveNote(ctx, n.kind, note)
	return saved, noteFailure(n.kind, err)
}

func (n DocumentNotes) Delete(ctx context.Context, documentID, id int64) error {
	return noteFailure(n.kind, n.repo.DeleteNote(ctx, n.kind, documentID, id))
}

type GlobalInstructions struct{ repo GlobalInstructionRepository }

func NewGlobalInstructions(repo GlobalInstructionRepository) GlobalInstructions {
	return GlobalInstructions{repo: repo}
}

func (g GlobalInstructions) List(ctx context.Context) ([]model.Note, error) {
	return g.repo.GlobalInstructions(ctx)
}

func (g GlobalInstructions) Create(ctx context.Context, content string) (model.Note, error) {
	return g.save(ctx, model.Note{Content: content})
}

func (g GlobalInstructions) Update(ctx context.Context, id int64, content string) (model.Note, error) {
	if PositiveID(id) != nil {
		return model.Note{}, Fail("not_found", "Instruction not found.")
	}
	return g.save(ctx, model.Note{ID: id, Content: content})
}

func (g GlobalInstructions) save(ctx context.Context, note model.Note) (model.Note, error) {
	if err := model.ValidateNoteContent(note.Content); err != nil {
		return model.Note{}, noteFailure("instruction", err)
	}
	saved, err := g.repo.SaveGlobalInstruction(ctx, note)
	return saved, noteFailure("instruction", err)
}

func (g GlobalInstructions) Delete(ctx context.Context, id int64) error {
	if PositiveID(id) != nil {
		return Fail("not_found", "Instruction not found.")
	}
	return noteFailure("instruction", g.repo.DeleteGlobalInstruction(ctx, id))
}

func noteName(kind string) string {
	if kind == "memory" {
		return "Memory"
	}
	return "Instruction"
}

func noteFailure(kind string, err error) error {
	if err == nil {
		return nil
	}
	name := noteName(kind)
	switch err.Error() {
	case "Note not found.":
		return Fail("not_found", name+" not found.")
	case "Content must not be empty.":
		return Fail("invalid_argument", name+" content must not be empty.")
	}
	return err
}
