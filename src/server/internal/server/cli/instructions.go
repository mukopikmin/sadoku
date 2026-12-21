package cli

import (
	"context"
	"io"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

type instructionRepository interface {
	usecase.NoteRepository
	usecase.GlobalInstructionRepository
}

// executeInstructionValue exposes a single text value without a resource ID.
func executeInstructionValue(ctx context.Context, repo instructionRepository, documentID int64, operation, input string, out io.Writer) error {
	var notes []model.Note
	var err error
	if documentID == 0 {
		notes, err = repo.GlobalInstructions(ctx)
	} else {
		notes, err = repo.Notes(ctx, "instruction", documentID)
	}
	if err != nil {
		return commandError("instruction", err)
	}
	content := ""
	if len(notes) > 0 {
		content = notes[0].Content
	}

	if operation == "set" {
		content = strings.TrimRight(strings.ReplaceAll(strings.ReplaceAll(input, "\r\n", "\n"), "\r", "\n"), "\n")
		if input == "" {
			content = ""
			if len(notes) > 0 {
				if documentID == 0 {
					err = repo.DeleteGlobalInstruction(ctx, notes[0].ID)
				} else {
					err = repo.DeleteNote(ctx, "instruction", documentID, notes[0].ID)
				}
			}
		} else if documentID == 0 {
			_, err = repo.SaveGlobalInstruction(ctx, model.Note{Content: content})
		} else {
			_, err = repo.SaveNote(ctx, "instruction", model.Note{DocumentID: documentID, Content: content})
		}
		if err != nil {
			return commandError("instruction", err)
		}
	}
	return printJSON(out, map[string]string{"content": content})
}
