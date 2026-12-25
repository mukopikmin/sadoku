package repository

import (
	"context"
	"database/sql"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func noteTable(kind string) string {
	if kind == "memory" {
		return "document_memory"
	}
	return "document_instruction"
}

func (r *Repository) Notes(ctx context.Context, kind string, id int64) ([]model.Note, error) {
	rows, err := r.DB.QueryContext(ctx, "SELECT id,document_id,content,created_at,updated_at FROM "+noteTable(kind)+" WHERE document_id=? ORDER BY id", id) // #nosec G202 -- The table identifier comes from a fixed internal allowlist; values use SQL parameters.
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []model.Note{}
	for rows.Next() {
		var n model.Note
		if err = rows.Scan(&n.ID, &n.DocumentID, &n.Content, &n.CreatedAt, &n.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, n)
	}
	return list, rows.Err()
}

func (r *Repository) SaveNote(ctx context.Context, kind string, n model.Note) (model.Note, error) {
	now := db.Now()
	if kind == "instruction" && n.ID == 0 {
		err := r.DB.QueryRowContext(ctx, `INSERT INTO document_instruction(document_id,content,created_at,updated_at) VALUES(?,?,?,?)
			ON CONFLICT(document_id) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at
			RETURNING id,document_id,content,created_at,updated_at`, n.DocumentID, n.Content, now, now).
			Scan(&n.ID, &n.DocumentID, &n.Content, &n.CreatedAt, &n.UpdatedAt)
		return n, err
	}
	var err error
	var res sql.Result
	if n.ID == 0 {
		n.CreatedAt = now
		res, err = r.DB.ExecContext(ctx, "INSERT INTO "+noteTable(kind)+"(document_id,content,created_at,updated_at) VALUES(?,?,?,?)", n.DocumentID, n.Content, now, now) // #nosec G202 -- The table identifier comes from a fixed internal allowlist; values use SQL parameters.
		if err == nil {
			n.ID, err = res.LastInsertId()
		}
	} else {
		res, err = r.DB.ExecContext(ctx, "UPDATE "+noteTable(kind)+" SET content=?,updated_at=? WHERE document_id=? AND id=?", n.Content, now, n.DocumentID, n.ID) // #nosec G202 -- The table identifier comes from a fixed internal allowlist; values use SQL parameters.
		if err == nil {
			count, _ := res.RowsAffected()
			if count == 0 {
				return n, usecase.Fail("not_found", "Note not found.")
			}
		}
	}
	if err != nil {
		return n, err
	}
	list, err := r.Notes(ctx, kind, n.DocumentID)
	if err != nil {
		return n, err
	}
	for _, saved := range list {
		if saved.ID == n.ID {
			return saved, nil
		}
	}
	return n, usecase.Fail("not_found", "Note not found.")
}

func (r *Repository) DeleteNote(ctx context.Context, kind string, docID, id int64) error {
	return remove(ctx, r.DB, "DELETE FROM "+noteTable(kind)+" WHERE document_id=? AND id=?", []any{docID, id}, "Note")
}
