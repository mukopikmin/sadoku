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

const syncColumns = `id, document_id, url, source_hash, destination_hash, synced_at, generation`

func scanDocumentSync(row interface{ Scan(...any) error }) (*model.DocumentSync, error) {
	var record model.DocumentSync
	err := row.Scan(&record.ID, &record.DocumentID, &record.URL,
		&record.SourceHash, &record.DestinationHash, &record.SyncedAt, &record.Generation)
	if err != nil {
		return nil, err
	}
	return &record, nil
}

func (r *Repository) DocumentSyncs(ctx context.Context, filter model.DocumentSyncFilter) ([]model.DocumentSync, error) {
	rows, err := r.DB.QueryContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE (? = 0 OR document_id = ?) AND (? = '' OR url = ?)
		ORDER BY document_id, url`, filter.DocumentID, filter.DocumentID, filter.URL, filter.URL)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	records := []model.DocumentSync{}
	for rows.Next() {
		record, err := scanDocumentSync(rows)
		if err != nil {
			return nil, err
		}
		records = append(records, *record)
	}
	return records, rows.Err()
}

func (r *Repository) DocumentSyncHistory(ctx context.Context, documentID, beforeID int64) ([]model.DocumentSyncEvent, int64, error) {
	const pageSize = 20
	query := `SELECT id, url, synced_at FROM document_sync_history WHERE document_id = ?`
	args := []any{documentID}
	if beforeID != 0 {
		query += ` AND (synced_at, id) < (
			SELECT synced_at, id FROM document_sync_history WHERE document_id = ? AND id = ?
		)`
		args = append(args, documentID, beforeID)
	}
	query += " ORDER BY synced_at DESC, id DESC LIMIT ?"
	rows, err := r.DB.QueryContext(ctx, query, append(args, pageSize+1)...)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = rows.Close() }()
	var events []model.DocumentSyncEvent
	for rows.Next() {
		var event model.DocumentSyncEvent
		if err := rows.Scan(&event.ID, &event.URL, &event.SyncedAt); err != nil {
			return nil, 0, err
		}
		events = append(events, event)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if len(events) > pageSize {
		return events[:pageSize], events[pageSize-1].ID, nil
	}
	return events, 0, nil
}

func (r *Repository) AddDocumentSync(ctx context.Context, record model.DocumentSync) (*model.DocumentSync, error) {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	result, err := scanDocumentSync(tx.QueryRowContext(ctx, `INSERT INTO document_sync
		(document_id, url, source_hash, destination_hash, synced_at, generation)
		SELECT id, ?, ?, ?, ?, 1 FROM comment_document WHERE id = ?
		ON CONFLICT DO NOTHING RETURNING `+syncColumns,
		record.URL, record.SourceHash, record.DestinationHash, db.Now(), record.DocumentID))
	if errors.Is(err, sql.ErrNoRows) {
		var registered bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM comment_document WHERE id = ?)`, record.DocumentID).Scan(&registered); err != nil {
			return nil, err
		}
		if !registered {
			return nil, usecase.Fail("not_found", fmt.Sprintf("Document %d not found. Register the source with sadoku document add.", record.DocumentID))
		}
		return nil, usecase.Fail("conflict", "A sync record already exists for this URL.")
	}
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO document_sync_history (document_id, url, synced_at) VALUES (?, ?, ?)`,
		result.DocumentID, result.URL, result.SyncedAt); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return result, nil
}

func (r *Repository) UpdateDocumentSync(ctx context.Context, record model.DocumentSync) (*model.DocumentSync, error) {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	syncedAt := db.Now()
	// Compare fingerprints before replacing them. Starting with a write lets
	// SQLite serialize competing generations without upgrading a read lock.
	if _, err := tx.ExecContext(ctx, `INSERT INTO document_sync_history (document_id, url, synced_at)
		SELECT document_id, url, ? FROM document_sync
		WHERE id = ? AND generation = ? AND (source_hash <> ? OR destination_hash <> ?)`,
		syncedAt, record.ID, record.Generation, record.SourceHash, record.DestinationHash); err != nil {
		return nil, err
	}
	result, err := scanDocumentSync(tx.QueryRowContext(ctx, `UPDATE document_sync
		SET source_hash = ?, destination_hash = ?, synced_at = ?, generation = generation + 1
		WHERE id = ? AND generation = ? RETURNING `+syncColumns,
		record.SourceHash, record.DestinationHash, syncedAt, record.ID, record.Generation))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, syncRecordChanged()
	}
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return result, nil
}

func (r *Repository) DeleteDocumentSync(ctx context.Context, id, generation int64) error {
	result, err := r.DB.ExecContext(ctx, `DELETE FROM document_sync WHERE id = ? AND generation = ?`, id, generation)
	if err != nil {
		return err
	}
	if count, err := result.RowsAffected(); err != nil || count == 1 {
		return err
	}
	return syncRecordChanged()
}

func syncRecordChanged() error {
	return usecase.Fail("conflict", "Sync record has changed or is missing. List it again to verify its ID and generation.")
}
