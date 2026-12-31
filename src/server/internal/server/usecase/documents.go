package usecase

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

type DocumentRepository interface {
	Ensure(context.Context, string) (model.Document, error)
	FindDocument(context.Context, string) (model.Document, bool, error)
	EnsureMany(context.Context, []string) ([]model.RegisteredDocument, error)
	Documents(context.Context) ([]model.Document, error)
	SetTitle(context.Context, int64, *string) error
}

type RevisionRepository interface {
	InitializedSnapshots(context.Context, []int64) (map[int64]bool, error)
	InitializeSnapshot(context.Context, int64, string) error
	Snapshot(context.Context, int64) (*string, *string, error)
	Revisions(context.Context, int64) ([]model.Revision, error)
	DocumentSyncHistory(context.Context, int64, int64) ([]model.DocumentSyncEvent, int64, error)
	Revision(context.Context, int64, int64) (model.Revision, error)
	RecordRevision(context.Context, int64, string) error
	CaptureRevision(context.Context, int64, string) (int64, error)
	MatchesRevision(context.Context, int64, int64, string) (bool, error)
}
