package usecase

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

type TagRepository interface {
	Tags(context.Context, int64) ([]model.Tag, error)
	SaveTag(context.Context, model.Tag) (model.Tag, error)
	UpdateTag(context.Context, int64, model.TagPatch) (model.Tag, error)
	DeleteTag(context.Context, int64) error
	ReplaceTagReferences(context.Context, int64, []model.TagReference) ([]model.Tag, error)
}
