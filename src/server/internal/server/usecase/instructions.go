package usecase

import (
	"context"
	"strings"
)

type instructionRepository interface {
	NoteRepository
	GlobalInstructionRepository
}

// Instructions sets the single instruction value in each scope.
type Instructions struct {
	document DocumentNotes
	global   GlobalInstructions
}

func NewInstructions(repo instructionRepository) Instructions {
	return Instructions{document: NewDocumentInstructions(repo), global: NewGlobalInstructions(repo)}
}

// Set saves the normalized content. An empty input clears the instruction.
func (i Instructions) Set(ctx context.Context, documentID int64, input string) (string, error) {
	if input == "" {
		if documentID == 0 {
			return "", i.global.repo.ClearGlobalInstruction(ctx)
		}
		notes, err := i.document.List(ctx, documentID)
		if err != nil || len(notes) == 0 {
			return "", err
		}
		return "", i.document.Delete(ctx, documentID, notes[0].ID)
	}

	var err error
	content := strings.TrimRight(strings.ReplaceAll(strings.ReplaceAll(input, "\r\n", "\n"), "\r", "\n"), "\n")
	if documentID == 0 {
		_, err = i.global.Create(ctx, content)
	} else {
		_, err = i.document.Create(ctx, documentID, content)
	}
	return content, err
}
