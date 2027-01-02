package repository

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (r *Repository) SaveGlobalInstruction(ctx context.Context, n model.Note) (model.Note, error) {
	now := db.Now()
	if n.ID == 0 {
		err := r.DB.QueryRowContext(ctx, `INSERT INTO global_instruction(content,created_at,updated_at) VALUES(?,?,?)
			ON CONFLICT DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at
			RETURNING id,content,created_at,updated_at`, n.Content, now, now).
			Scan(&n.ID, &n.Content, &n.CreatedAt, &n.UpdatedAt)
		return n, err
	} else {
		res, err := r.DB.ExecContext(ctx, "UPDATE global_instruction SET content=?,updated_at=? WHERE id=?", n.Content, now, n.ID)
		if err != nil {
			return n, err
		}
		count, err := res.RowsAffected()
		if err != nil {
			return n, err
		}
		if count == 0 {
			return n, usecase.Fail("not_found", "Note not found.")
		}
	}

	err := r.DB.QueryRowContext(ctx, "SELECT id,content,created_at,updated_at FROM global_instruction WHERE id=?", n.ID).Scan(&n.ID, &n.Content, &n.CreatedAt, &n.UpdatedAt)
	return n, err
}

func (r *Repository) DeleteGlobalInstruction(ctx context.Context, id int64) error {
	return remove(ctx, r.DB, "DELETE FROM global_instruction WHERE id=?", []any{id}, "Note")
}

// ClearGlobalInstruction also succeeds when the singleton is already absent.
func (r *Repository) ClearGlobalInstruction(ctx context.Context) error {
	_, err := r.DB.ExecContext(ctx, "DELETE FROM global_instruction")
	return err
}
