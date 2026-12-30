package usecase

import (
	"context"
	"fmt"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

type TagRepository interface {
	Tags(context.Context, int64) ([]model.Tag, error)
	SaveTag(context.Context, model.Tag) (model.Tag, error)
	UpdateTag(context.Context, int64, model.TagPatch) (model.Tag, error)
	DeleteTag(context.Context, int64) error
	ReplaceTagReferences(context.Context, int64, []model.TagReference) ([]model.Tag, error)
}

type Tags struct{ repo TagRepository }

func NewTags(repo TagRepository) Tags { return Tags{repo: repo} }

func (t Tags) List(ctx context.Context) ([]model.Tag, error) {
	return t.repo.Tags(ctx, 0)
}

func (t Tags) Create(ctx context.Context, name string) (model.Tag, error) {
	name, err := model.NormalizeTagName(name)
	if err != nil {
		return model.Tag{}, FromModelError(err)
	}
	tag, err := t.repo.SaveTag(ctx, model.Tag{Name: name, BackgroundColor: model.DefaultTagBackgroundColor})
	return tag, tagWriteError(err)
}

func tagWriteError(err error) error {
	if err != nil && strings.Contains(err.Error(), "UNIQUE") {
		return Fail("already_exists", "Tag name already exists.")
	}
	return err
}

func (t Tags) Update(ctx context.Context, id int64, patch model.TagPatch) (model.Tag, error) {
	if PositiveID(id) != nil {
		return model.Tag{}, Fail("invalid_argument", "Tag id must be a positive integer.")
	}
	if patch.Name != nil {
		name, err := model.NormalizeTagName(*patch.Name)
		if err != nil {
			return model.Tag{}, FromModelError(err)
		}
		patch.Name = &name
	}
	if patch.BackgroundColor != nil {
		color, err := model.NormalizeTagBackgroundColor(*patch.BackgroundColor)
		if err != nil {
			return model.Tag{}, FromModelError(err)
		}
		patch.BackgroundColor = &color
	}
	tag, err := t.repo.UpdateTag(ctx, id, patch)
	return tag, tagWriteError(err)
}

func (t Tags) Delete(ctx context.Context, id int64) error {
	if PositiveID(id) != nil {
		return Fail("invalid_argument", "Tag id must be a positive integer.")
	}
	err := t.repo.DeleteTag(ctx, id)
	if err != nil && err.Error() == "Tag not found." {
		return Fail("not_found", fmt.Sprintf("Tag %d not found.", id))
	}
	return err
}

func (t Tags) ReplaceDocumentTags(ctx context.Context, documentID int64, refs []model.TagReference) ([]model.Tag, error) {
	if err := model.ValidateDocumentTagCount(len(refs)); err != nil {
		return nil, FromModelError(err)
	}
	normalized := make([]model.TagReference, len(refs))
	for i, ref := range refs {
		if (ref.ID != 0) == (ref.Name != "") {
			return nil, Fail("invalid_argument", "Each tag must contain either an id or name.")
		}
		if ref.Name != "" {
			name, err := model.NormalizeTagName(ref.Name)
			if err != nil {
				return nil, FromModelError(err)
			}
			ref.Name = name
		} else if PositiveID(ref.ID) != nil {
			return nil, Fail("invalid_argument", "Tag id must be a positive integer.")
		}
		normalized[i] = ref
	}
	return t.repo.ReplaceTagReferences(ctx, documentID, normalized)
}
