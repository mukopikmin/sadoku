package repository

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

const syncColumns = `id, document_id, service, target, destination_id,
	source_hash, destination_hash, synced_at, generation`

func scanDocumentSync(row interface{ Scan(...any) error }) (*model.DocumentSync, error) {
	var record model.DocumentSync
	err := row.Scan(&record.ID, &record.DocumentID, &record.Service, &record.Target, &record.DestinationID,
		&record.SourceHash, &record.DestinationHash, &record.SyncedAt, &record.Generation)
	if err != nil {
		return nil, err
	}
	return &record, nil
}

func (r *Repository) DocumentSyncs(ctx context.Context, documentID int64) ([]model.DocumentSync, error) {
	rows, err := r.DB.QueryContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE (? = 0 OR document_id = ?) ORDER BY document_id, service, target`, documentID, documentID)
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

func (r *Repository) LookupDocumentSync(ctx context.Context, key model.DocumentSyncKey) (*model.DocumentSync, error) {
	destination, direct := strings.CutPrefix(key.Target, "id:")
	if !direct {
		destination = ""
	}
	record, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE service = ? AND ((document_id = ? AND target = ?) OR destination_id = ?)`,
		key.Service, key.DocumentID, key.Target, destination))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if record.DocumentID != key.DocumentID {
		return nil, usecase.Fail("conflict", "Destination is already recorded for another document.")
	}
	return record, nil
}

// RecordDocumentSync creates a verified record or updates the version the
// caller read. The conditional update protects local records from stale results.
func (r *Repository) RecordDocumentSync(ctx context.Context, record model.DocumentSync) (*model.DocumentSync, error) {
	var row *sql.Row
	if record.ID == 0 {
		row = r.DB.QueryRowContext(ctx, `INSERT INTO document_sync
			(document_id, service, target, destination_id, source_hash, destination_hash, synced_at, generation)
			VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING RETURNING `+syncColumns,
			record.DocumentID, record.Service, record.Target, record.DestinationID, record.SourceHash, record.DestinationHash, db.Now())
	} else {
		row = r.DB.QueryRowContext(ctx, `UPDATE document_sync
			SET source_hash = ?, destination_hash = ?, synced_at = ?, generation = generation + 1
			WHERE id = ? AND generation = ? AND document_id = ? AND service = ?
				AND destination_id = ? AND (target = ? OR ? = 'id:' || destination_id)
			RETURNING `+syncColumns, record.SourceHash, record.DestinationHash, db.Now(),
			record.ID, record.Generation, record.DocumentID, record.Service, record.DestinationID, record.Target, record.Target)
	}
	result, err := scanDocumentSync(row)
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("conflict", "Sync record already exists or has changed. Look it up again and verify the live destination.")
	}
	return result, err
}

func (r *Repository) ForgetDocumentSync(ctx context.Context, mappingID, generation int64, destinationID string) error {
	result, err := r.DB.ExecContext(ctx, `DELETE FROM document_sync
		WHERE id = ? AND generation = ? AND destination_id = ?`,
		mappingID, generation, destinationID)
	if err != nil {
		return err
	}
	if count, err := result.RowsAffected(); err != nil || count == 1 {
		return err
	}
	return usecase.Fail("conflict", "Sync record has changed or is missing. Check the mapping ID, destination ID, and generation.")
}
