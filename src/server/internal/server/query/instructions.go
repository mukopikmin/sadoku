package query

import (
	"context"
	"database/sql"
	"errors"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func (q *Query) ListGlobalInstructions(ctx context.Context) ([]model.Note, error) {
	rows, err := q.db.QueryContext(ctx, "SELECT id,content,created_at,updated_at FROM global_instruction ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	notes := []model.Note{}
	for rows.Next() {
		var n model.Note
		if err := rows.Scan(&n.ID, &n.Content, &n.CreatedAt, &n.UpdatedAt); err != nil {
			return nil, err
		}
		notes = append(notes, n)
	}
	return notes, rows.Err()
}

// Instruction returns the singleton content for the CLI, or an empty string if unset.
func (q *Query) Instruction(ctx context.Context, documentID int64) (string, error) {
	var row *sql.Row
	if documentID == 0 {
		row = q.db.QueryRowContext(ctx, "SELECT content FROM global_instruction")
	} else {
		row = q.db.QueryRowContext(ctx, "SELECT content FROM document_instruction WHERE document_id=?", documentID)
	}
	var content string
	err := row.Scan(&content)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return content, err
}
