package repository

import (
	"context"
	"database/sql"
	"errors"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

// All document lists in a database use this row for the saved filter.
const savedDocumentFilterID = 1

func (r *Repository) DocumentFilter(ctx context.Context) (*model.DocumentFilter, error) {
	rows, err := r.DB.QueryContext(ctx, `
		SELECT f.query, t.id, t.name, t.background_color
		FROM document_filter f
		LEFT JOIN document_filter_tag l ON l.filter_id = f.id
		LEFT JOIN document_tag t ON t.id = l.tag_id
		WHERE f.id = ? ORDER BY t.name, t.id`, savedDocumentFilterID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var filter *model.DocumentFilter
	for rows.Next() {
		var query string
		var tagID sql.NullInt64
		var tagName, color sql.NullString
		if err := rows.Scan(&query, &tagID, &tagName, &color); err != nil {
			return nil, err
		}
		if filter == nil {
			filter = &model.DocumentFilter{Query: query}
		}
		if tagID.Valid {
			filter.Tags = append(filter.Tags, model.Tag{ID: tagID.Int64, Name: tagName.String, BackgroundColor: color.String})
		}
	}
	return filter, rows.Err()
}

func (r *Repository) SaveDocumentFilter(ctx context.Context, query string, tagIDs []int64) error {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `INSERT INTO document_filter(id, query) VALUES(?,?)
		ON CONFLICT(id) DO UPDATE SET query=excluded.query`, savedDocumentFilterID, query); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM document_filter_tag WHERE filter_id=?", savedDocumentFilterID); err != nil {
		return err
	}
	for _, tagID := range tagIDs {
		var inserted int64
		err := tx.QueryRowContext(ctx, `INSERT INTO document_filter_tag(filter_id, tag_id)
			SELECT ?, id FROM document_tag WHERE id=? RETURNING tag_id`, savedDocumentFilterID, tagID).Scan(&inserted)
		if errors.Is(err, sql.ErrNoRows) {
			return usecase.Fail("invalid_argument", "A selected tag no longer exists.")
		}
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *Repository) DeleteDocumentFilter(ctx context.Context) error {
	_, err := r.DB.ExecContext(ctx, "DELETE FROM document_filter WHERE id=?", savedDocumentFilterID)
	return err
}
