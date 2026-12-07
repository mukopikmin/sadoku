package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/mattn/go-sqlite3"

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

func (r *Repository) DocumentSyncs(ctx context.Context, filter model.DocumentSyncFilter) ([]model.DocumentSync, error) {
	destination, direct := strings.CutPrefix(filter.Target, "id:")
	if !direct {
		destination = ""
	}
	rows, err := r.DB.QueryContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE (? = 0 OR document_id = ?) AND (? = '' OR service = ?)
			AND (? = '' OR target = ? OR destination_id = NULLIF(?, ''))
		ORDER BY document_id, service, target`,
		filter.DocumentID, filter.DocumentID, filter.Service, filter.Service,
		filter.Target, filter.Target, destination)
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

func (r *Repository) AddDocumentSync(ctx context.Context, record model.DocumentSync) (*model.DocumentSync, error) {
	result, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `INSERT INTO document_sync
		(document_id, service, target, destination_id, source_hash, destination_hash, synced_at, generation)
		VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING RETURNING `+syncColumns,
		record.DocumentID, record.Service, record.Target, record.DestinationID, record.SourceHash, record.DestinationHash, db.Now()))
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("conflict", "A sync record already exists for this target or destination.")
	}
	if sqliteErr, ok := errors.AsType[sqlite3.Error](err); ok && sqliteErr.ExtendedCode == sqlite3.ErrConstraintForeignKey {
		err = usecase.Fail("not_found", fmt.Sprintf("Document %d not found. Register the source with sadoku document add.", record.DocumentID))
	}
	return result, err
}

func (r *Repository) UpdateDocumentSync(ctx context.Context, record model.DocumentSync) (*model.DocumentSync, error) {
	result, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `UPDATE document_sync
		SET source_hash = ?, destination_hash = ?, synced_at = ?, generation = generation + 1
		WHERE id = ? AND generation = ? RETURNING `+syncColumns,
		record.SourceHash, record.DestinationHash, db.Now(), record.ID, record.Generation))
	if errors.Is(err, sql.ErrNoRows) {
		err = syncRecordChanged()
	}
	return result, err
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
