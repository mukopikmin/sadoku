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

type persistence interface {
	usecase.DocumentRepository
	usecase.RevisionRepository
	usecase.CommentRepository
	usecase.CommentNotificationRepository
	usecase.TableLayoutRepository
	usecase.TagRepository
	usecase.NoteRepository
	usecase.GlobalInstructionRepository
	Statistics(context.Context, bool) (model.DatabaseStatistics, error)
}

// NewRepositories wires a single repository into the session's persistence dependencies.
func NewRepositories(repo persistence) Repositories {
	return Repositories{
		Documents:            repo,
		Revisions:            repo,
		Comments:             repo,
		CommentNotifications: repo,
		TableLayouts:         repo,
		Tags:                 repo,
		Notes:                repo,
		GlobalInstructions:   repo,
		Statistics:           repo.Statistics,
	}
}
