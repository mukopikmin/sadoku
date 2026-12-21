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
