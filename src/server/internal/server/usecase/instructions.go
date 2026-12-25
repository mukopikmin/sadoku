package usecase

import (
	"context"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

type instructionRepository interface {
	NoteRepository
	GlobalInstructionRepository
}

// Instructions reads and sets the single instruction value in each scope.
type Instructions struct {
	repo instructionRepository
}

func NewInstructions(repo instructionRepository) Instructions {
	return Instructions{repo: repo}
}

// Get returns the instruction for a document, or the global instruction when documentID is zero.
func (i Instructions) Get(ctx context.Context, documentID int64) (string, error) {
	notes, err := i.list(ctx, documentID)
	if err != nil || len(notes) == 0 {
		return "", err
	}
	return notes[0].Content, nil
}

// Set saves the normalized content. An empty input clears the instruction.
func (i Instructions) Set(ctx context.Context, documentID int64, input string) (string, error) {
	notes, err := i.list(ctx, documentID)
	if err != nil {
		return "", err
	}
	if input == "" {
		if len(notes) == 0 {
			return "", nil
		}
		if documentID == 0 {
			return "", i.repo.DeleteGlobalInstruction(ctx, notes[0].ID)
		}
		return "", i.repo.DeleteNote(ctx, "instruction", documentID, notes[0].ID)
	}

	content := strings.TrimRight(strings.ReplaceAll(strings.ReplaceAll(input, "\r\n", "\n"), "\r", "\n"), "\n")
	if documentID == 0 {
		_, err = i.repo.SaveGlobalInstruction(ctx, model.Note{Content: content})
	} else {
		_, err = i.repo.SaveNote(ctx, "instruction", model.Note{DocumentID: documentID, Content: content})
	}
	return content, err
}

func (i Instructions) list(ctx context.Context, documentID int64) ([]model.Note, error) {
	if documentID == 0 {
		return i.repo.GlobalInstructions(ctx)
	}
	return i.repo.Notes(ctx, "instruction", documentID)
}
