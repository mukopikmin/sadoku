package session

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

// Repositories groups the persistence dependencies used by a preview session.
type Repositories struct {
	Documents            usecase.DocumentRepository
	Revisions            usecase.RevisionRepository
	Comments             usecase.CommentRepository
	CommentNotifications usecase.CommentNotificationRepository
	TableLayouts         usecase.TableLayoutRepository
	Tags                 usecase.TagRepository
	Notes                usecase.NoteRepository
	GlobalInstructions   usecase.GlobalInstructionRepository
	Statistics           func(context.Context, bool) (model.DatabaseStatistics, error)
}
