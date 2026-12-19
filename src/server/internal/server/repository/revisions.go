package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (r *Repository) Snapshot(ctx context.Context, id int64) (*string, *string, error) {
	var current, previous *string
	err := r.DB.QueryRowContext(ctx, `SELECT (SELECT markdown FROM document_revision WHERE id=d.source_revision_id),(SELECT markdown FROM document_revision WHERE id=d.previous_source_revision_id) FROM comment_document d WHERE id=?`, id).Scan(&current, &previous)
	return current, previous, err
}

func (r *Repository) Revisions(ctx context.Context, id int64) ([]model.Revision, error) {
	rows, err := r.DB.QueryContext(ctx, "SELECT id,recorded_at FROM document_revision WHERE document_id=? ORDER BY id DESC LIMIT 20", id)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []model.Revision{}
	for rows.Next() {
		var rev model.Revision
		if err = rows.Scan(&rev.ID, &rev.RecordedAt); err != nil {
			return nil, err
		}
		list = append(list, rev)
	}
	return list, rows.Err()
}

func (r *Repository) Revision(ctx context.Context, id, revID int64) (model.Revision, error) {
	var rev model.Revision
	err := r.DB.QueryRowContext(ctx, `SELECT id,recorded_at,markdown,(SELECT markdown FROM document_revision p WHERE p.document_id=r.document_id AND p.id<r.id ORDER BY p.id DESC LIMIT 1) FROM document_revision r WHERE document_id=? AND id=?`, id, revID).Scan(&rev.ID, &rev.RecordedAt, &rev.Markdown, &rev.PreviousMarkdown)
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("not_found", "Document revision not found.")
	}
	return rev, err
}

func record(ctx context.Context, tx *sql.Tx, id int64, markdown string) (int64, error) {
	res, err := tx.ExecContext(ctx, "INSERT INTO document_revision(document_id,markdown) VALUES(?,?)", id, markdown)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (r *Repository) RecordRevision(ctx context.Context, id int64, markdown string) error {
	_, err := r.CaptureRevision(ctx, id, markdown)
	return err
}

// CaptureRevision records displayed Markdown without advancing the source
// revision used by saved comment positions.
func (r *Repository) CaptureRevision(ctx context.Context, id int64, markdown string) (int64, error) {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()
	revID, err := recordLatest(ctx, tx, id, markdown)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return revID, nil
}

func recordLatest(ctx context.Context, tx *sql.Tx, id int64, markdown string) (int64, error) {
	var previous string
	var revID int64
	err := tx.QueryRowContext(ctx, `SELECT id,markdown FROM document_revision WHERE document_id=? ORDER BY id DESC LIMIT 1`, id).Scan(&revID, &previous)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && previous != markdown) {
		return record(ctx, tx, id, markdown)
	}
	return revID, err
}

func (r *Repository) MatchesRevision(ctx context.Context, id, revID int64, markdown string) (bool, error) {
	var matches bool
	err := r.DB.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM document_revision WHERE id=? AND document_id=? AND markdown=?)`, revID, id, markdown).Scan(&matches)
	return matches, err
}

// InitializedSnapshots checks only the current session's IDs without loading Markdown.
func (r *Repository) InitializedSnapshots(ctx context.Context, ids []int64) (map[int64]bool, error) {
	encoded, err := json.Marshal(ids)
	if err != nil {
		return nil, err
	}
	rows, err := r.DB.QueryContext(ctx, `SELECT id FROM comment_document
		WHERE id IN (SELECT value FROM json_each(?)) AND source_revision_id IS NOT NULL`, string(encoded))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	initialized := make(map[int64]bool)
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		initialized[id] = true
	}
	return initialized, rows.Err()
}

func (r *Repository) InitializeSnapshot(ctx context.Context, id int64, markdown string) error {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var revID *int64
	if err = tx.QueryRowContext(ctx, "SELECT source_revision_id FROM comment_document WHERE id=?", id).Scan(&revID); err != nil {
		return err
	}
	if revID == nil {
		result, err := tx.ExecContext(ctx, "INSERT INTO document_revision(document_id,markdown) VALUES(?,?)", id, markdown)
		if err != nil {
			return err
		}
		id2, err := result.LastInsertId()
		if err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "UPDATE comment_document SET source_revision_id=? WHERE id=?", id2, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}
