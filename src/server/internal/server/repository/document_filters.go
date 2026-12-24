package repository

import (
	"context"
	"database/sql"
	"errors"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (r *Repository) DocumentFilters(ctx context.Context) ([]model.DocumentFilter, error) {
	rows, err := r.DB.QueryContext(ctx, `
		SELECT f.id, f.name, f.query, t.id, t.name, t.background_color
		FROM document_filter f
		LEFT JOIN document_filter_tag l ON l.filter_id = f.id
		LEFT JOIN document_tag t ON t.id = l.tag_id
		ORDER BY f.name COLLATE NOCASE, f.id, t.name, t.id`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var filters []model.DocumentFilter
	for rows.Next() {
		var filter model.DocumentFilter
		var tagID sql.NullInt64
		var tagName, color sql.NullString
		if err := rows.Scan(&filter.ID, &filter.Name, &filter.Query, &tagID, &tagName, &color); err != nil {
			return nil, err
		}
		if len(filters) == 0 || filters[len(filters)-1].ID != filter.ID {
			filters = append(filters, filter)
		}
		if tagID.Valid {
			current := &filters[len(filters)-1]
			current.Tags = append(current.Tags, model.Tag{ID: tagID.Int64, Name: tagName.String, BackgroundColor: color.String})
		}
	}
	return filters, rows.Err()
}

func (r *Repository) SaveDocumentFilter(ctx context.Context, id int64, name, query string, tagIDs []int64) (int64, error) {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()
	var savedID int64
	if id == 0 {
		err = tx.QueryRowContext(ctx, `INSERT INTO document_filter(name, query) VALUES(?,?)
			ON CONFLICT(name) DO NOTHING RETURNING id`, name, query).Scan(&savedID)
	} else {
		err = tx.QueryRowContext(ctx, `UPDATE document_filter SET name=?1, query=?2
			WHERE id=?3 AND NOT EXISTS (SELECT 1 FROM document_filter WHERE name=?1 AND id<>?3)
			RETURNING id`, name, query, id).Scan(&savedID)
	}
	if errors.Is(err, sql.ErrNoRows) {
		if id != 0 {
			var exists bool
			if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM document_filter WHERE id=?)", id).Scan(&exists); err != nil {
				return 0, err
			}
			if !exists {
				return 0, usecase.Fail("not_found", "Filter not found.")
			}
		}
		return 0, usecase.Fail("already_exists", "Filter name already exists.")
	}
	if err != nil {
		return 0, err
	}
	if id != 0 {
		if _, err := tx.ExecContext(ctx, "DELETE FROM document_filter_tag WHERE filter_id=?", id); err != nil {
			return 0, err
		}
	}
	for _, tagID := range tagIDs {
		var inserted int64
		err := tx.QueryRowContext(ctx, `INSERT INTO document_filter_tag(filter_id, tag_id)
			SELECT ?, id FROM document_tag WHERE id=? RETURNING tag_id`, savedID, tagID).Scan(&inserted)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, usecase.Fail("invalid_argument", "A selected tag no longer exists.")
		}
		if err != nil {
			return 0, err
		}
	}
	return savedID, tx.Commit()
}

func (r *Repository) DeleteDocumentFilter(ctx context.Context, id int64) error {
	return remove(ctx, r.DB, "DELETE FROM document_filter WHERE id=?", []any{id}, "Filter")
}
