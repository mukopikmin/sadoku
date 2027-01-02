package repository

import (
	"context"
	"database/sql"
	"errors"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (r *Repository) SaveDocumentFilter(ctx context.Context, query string, tagIDs []int64) error {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `INSERT INTO document_filter(id, query) VALUES(?,?)
		ON CONFLICT(id) DO UPDATE SET query=excluded.query`, model.SavedDocumentFilterID, query); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM document_filter_tag WHERE filter_id=?", model.SavedDocumentFilterID); err != nil {
		return err
	}
	for _, tagID := range tagIDs {
		var inserted int64
		err := tx.QueryRowContext(ctx, `INSERT INTO document_filter_tag(filter_id, tag_id)
			SELECT ?, id FROM document_tag WHERE id=? RETURNING tag_id`, model.SavedDocumentFilterID, tagID).Scan(&inserted)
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
	_, err := r.DB.ExecContext(ctx, "DELETE FROM document_filter WHERE id=?", model.SavedDocumentFilterID)
	return err
}
