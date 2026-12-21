package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (r *Repository) Tags(ctx context.Context, documentID int64) ([]model.Tag, error) {
	query := `SELECT t.id,t.name,t.background_color,COUNT(l.document_id),t.created_at,t.updated_at FROM document_tag t LEFT JOIN document_tag_link l ON l.tag_id=t.id GROUP BY t.id ORDER BY t.name`
	args := []any{}
	if documentID != 0 {
		query = `SELECT t.id,t.name,t.background_color,0,t.created_at,t.updated_at FROM document_tag t JOIN document_tag_link l ON l.tag_id=t.id WHERE l.document_id=? ORDER BY t.name`
		args = append(args, documentID)
	}
	rows, err := r.DB.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []model.Tag{}
	for rows.Next() {
		var t model.Tag
		if err = rows.Scan(&t.ID, &t.Name, &t.BackgroundColor, &t.DocumentCount, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, t)
	}
	return list, rows.Err()
}

func (r *Repository) SaveTag(ctx context.Context, t model.Tag) (model.Tag, error) {
	if t.ID != 0 {
		return r.UpdateTag(ctx, t.ID, model.TagPatch{Name: &t.Name, BackgroundColor: &t.BackgroundColor})
	}
	now := db.Now()
	t.CreatedAt, t.UpdatedAt = now, now
	err := r.DB.QueryRowContext(ctx, "INSERT INTO document_tag(name,background_color,created_at,updated_at) VALUES(?,?,?,?) RETURNING id",
		t.Name, t.BackgroundColor, now, now).Scan(&t.ID)
	return t, err
}

func (r *Repository) UpdateTag(ctx context.Context, id int64, patch model.TagPatch) (model.Tag, error) {
	tag := model.Tag{ID: id}
	err := r.DB.QueryRowContext(ctx, `UPDATE document_tag SET
		updated_at=CASE WHEN name COLLATE BINARY != COALESCE(?1,name) OR background_color != COALESCE(?2,background_color)
			THEN ?3 ELSE updated_at END,
		name=COALESCE(?1,name), background_color=COALESCE(?2,background_color)
		WHERE id=?4 RETURNING name,background_color,created_at,updated_at`,
		patch.Name, patch.BackgroundColor, db.Now(), id).Scan(&tag.Name, &tag.BackgroundColor, &tag.CreatedAt, &tag.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("not_found", "Tag not found.")
	}
	return tag, err
}

func (r *Repository) DeleteTag(ctx context.Context, id int64) error {
	return remove(ctx, r.DB, "DELETE FROM document_tag WHERE id=?", []any{id}, "Tag")
}

func (r *Repository) ReplaceTags(ctx context.Context, id int64, ids []int64) error {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err = tx.ExecContext(ctx, "DELETE FROM document_tag_link WHERE document_id=?", id); err != nil {
		return err
	}
	for _, tag := range ids {
		if _, err = tx.ExecContext(ctx, "INSERT INTO document_tag_link(document_id,tag_id) VALUES(?,?) ON CONFLICT DO NOTHING", id, tag); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *Repository) ReplaceTagReferences(ctx context.Context, id int64, references []model.TagReference) ([]model.Tag, error) {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	ids := map[int64]bool{}
	for _, reference := range references {
		tagID := reference.ID
		if reference.Name != "" {
			err = tx.QueryRowContext(ctx, "SELECT id FROM document_tag WHERE name=?", reference.Name).Scan(&tagID)
			if errors.Is(err, sql.ErrNoRows) {
				now := db.Now()
				result, e := tx.ExecContext(ctx, "INSERT INTO document_tag(name,background_color,created_at,updated_at) VALUES(?,?,?,?)", reference.Name, model.DefaultTagBackgroundColor, now, now)
				if e != nil {
					return nil, e
				}
				tagID, err = result.LastInsertId()
			}
			if err != nil {
				return nil, err
			}
		} else {
			var found int64
			err = tx.QueryRowContext(ctx, "SELECT id FROM document_tag WHERE id=?", tagID).Scan(&found)
			if errors.Is(err, sql.ErrNoRows) {
				return nil, usecase.Fail("not_found", fmt.Sprintf("Tag %d not found.", tagID))
			}
			if err != nil {
				return nil, err
			}
		}
		if ids[tagID] {
			return nil, usecase.Fail("already_exists", "Tag is already added.")
		}
		ids[tagID] = true
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM document_tag_link WHERE document_id=?", id); err != nil {
		return nil, err
	}
	for tagID := range ids {
		if _, err = tx.ExecContext(ctx, "INSERT INTO document_tag_link(document_id,tag_id) VALUES(?,?)", id, tagID); err != nil {
			return nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return r.Tags(ctx, id)
}
