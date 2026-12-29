package session

import (
	"context"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func tagWriteError(err error) error {
	if err != nil && strings.Contains(err.Error(), "UNIQUE") {
		return usecase.Fail("already_exists", "Tag name already exists.")
	}
	return err
}

func (s *Session) UpdateTag(ctx context.Context, id int64, patch model.TagPatch) (model.Tag, error) {
	if usecase.PositiveID(id) != nil {
		return model.Tag{}, usecase.Fail("invalid_argument", "Tag id must be a positive integer.")
	}
	if patch.Name != nil {
		name, err := model.NormalizeTagName(*patch.Name)
		if err != nil {
			return model.Tag{}, usecase.FromModelError(err)
		}
		patch.Name = &name
	}
	if patch.BackgroundColor != nil {
		color, err := model.NormalizeTagBackgroundColor(*patch.BackgroundColor)
		if err != nil {
			return model.Tag{}, usecase.FromModelError(err)
		}
		patch.BackgroundColor = &color
	}
	tag, err := s.Repositories.Tags.UpdateTag(ctx, id, patch)
	return tag, tagWriteError(err)
}
