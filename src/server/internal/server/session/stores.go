package session

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

// Stores contains the persistence dependencies used by a preview session.
type Stores struct {
	Documents            usecase.DocumentStore
	Revisions            usecase.RevisionStore
	Comments             usecase.CommentStore
	CommentNotifications usecase.CommentNotificationStore
	TableLayouts         usecase.TableLayoutStore
	Tags                 usecase.TagStore
	Notes                usecase.NoteStore
	GlobalInstructions   usecase.GlobalInstructionStore
	Statistics           func(context.Context, bool) (model.DatabaseStatistics, error)
}

type persistence interface {
	usecase.DocumentStore
	usecase.RevisionStore
	usecase.CommentStore
	usecase.CommentNotificationStore
	usecase.TableLayoutStore
	usecase.TagStore
	usecase.NoteStore
	usecase.GlobalInstructionStore
	Statistics(context.Context, bool) (model.DatabaseStatistics, error)
}

// NewStores wires a single repository into the session's persistence dependencies.
func NewStores(repo persistence) Stores {
	return Stores{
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
