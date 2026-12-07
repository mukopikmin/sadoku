package repository

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

const syncColumns = `id, document_id, service, target, COALESCE(destination_id, ''),
	COALESCE(source_hash, ''), COALESCE(destination_hash, ''), COALESCE(synced_at, ''), generation,
	COALESCE(pending_token, ''), COALESCE(pending_source_hash, ''),
	COALESCE(pending_destination_hash, ''), COALESCE(pending_since, ''),
	COALESCE(creation_name, ''), COALESCE(creation_title, ''), COALESCE(pending_operation_id, '')`

func scanDocumentSync(row interface{ Scan(...any) error }) (*model.DocumentSync, error) {
	var sync model.DocumentSync
	err := row.Scan(&sync.ID, &sync.DocumentID, &sync.Service, &sync.Target, &sync.DestinationID,
		&sync.SourceHash, &sync.DestinationHash, &sync.SyncedAt, &sync.Generation, &sync.PendingToken,
		&sync.PendingSourceHash, &sync.PendingDestinationHash, &sync.PendingSince,
		&sync.CreationName, &sync.CreationTitle, &sync.PendingOperationID)
	if err != nil {
		return nil, err
	}
	return &sync, nil
}

func (r *Repository) DocumentSyncs(ctx context.Context, documentID int64) ([]model.DocumentSync, error) {
	rows, err := r.DB.QueryContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE (? = 0 OR document_id = ?) ORDER BY document_id, service, target`, documentID, documentID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	syncs := []model.DocumentSync{}
	for rows.Next() {
		sync, err := scanDocumentSync(rows)
		if err != nil {
			return nil, err
		}
		syncs = append(syncs, *sync)
	}
	return syncs, rows.Err()
}

func syncDestinationID(target string) string {
	if id, ok := strings.CutPrefix(target, "id:"); ok {
		return id
	}
	return ""
}

func (r *Repository) LookupDocumentSync(ctx context.Context, key model.DocumentSyncKey) (model.DocumentSyncResult, error) {
	destination := syncDestinationID(key.Target)
	sync, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE service = ? AND ((document_id = ? AND target = ?) OR destination_id = ?)`,
		key.Service, key.DocumentID, key.Target, destination))
	if errors.Is(err, sql.ErrNoRows) {
		return model.DocumentSyncResult{Status: "unmapped"}, nil
	}
	if err != nil {
		return model.DocumentSyncResult{}, err
	}
	if sync.DocumentID != key.DocumentID {
		return model.DocumentSyncResult{}, usecase.Fail("conflict", "Destination is already mapped to another document.")
	}
	return model.DocumentSyncResult{Status: "found", Mapping: sync}, nil
}

func (r *Repository) BeginDocumentSync(ctx context.Context, key model.DocumentSyncKey, generation int64, sourceHash, destinationHash string) (model.DocumentSyncResult, error) {
	lookup, err := r.LookupDocumentSync(ctx, key)
	if err != nil {
		return model.DocumentSyncResult{}, err
	}
	sync := lookup.Mapping
	destinationID := syncDestinationID(key.Target)
	var currentGeneration int64
	if sync != nil {
		currentGeneration = sync.Generation
		destinationID = sync.DestinationID
	}
	result := model.DocumentSyncResult{Mapping: sync}
	switch {
	case generation != currentGeneration:
		result.Status = "stale"
	case sync != nil && sync.PendingToken != "":
		result.Status = "pending"
	case destinationID != "" && destinationHash == "":
		result.Status = "destination-unavailable"
	case destinationID == "" && destinationHash != "":
		return model.DocumentSyncResult{}, usecase.Fail("invalid", "A destination fingerprint requires a known destination ID.")
	case sync != nil && sync.DestinationHash != "" && sync.DestinationHash != destinationHash:
		result.Status = "conflict"
	case sync != nil && sync.SourceHash == sourceHash:
		result.Status = "unchanged"
	}
	if result.Status != "" {
		return result, nil
	}

	token, now := rand.Text(), db.Now()
	var row *sql.Row
	if sync == nil {
		row = r.DB.QueryRowContext(ctx, `INSERT INTO document_sync
			(document_id, service, target, destination_id, generation, pending_token,
			 pending_source_hash, pending_destination_hash, pending_since)
			VALUES (?, ?, ?, NULLIF(?, ''), 1, ?, ?, NULLIF(?, ''), ?)
			ON CONFLICT DO NOTHING RETURNING `+syncColumns,
			key.DocumentID, key.Service, key.Target, destinationID, token, sourceHash, destinationHash, now)
	} else {
		row = r.DB.QueryRowContext(ctx, `UPDATE document_sync SET generation = generation + 1,
			pending_token = ?, pending_source_hash = ?, pending_destination_hash = NULLIF(?, ''), pending_since = ?
			WHERE id = ? AND generation = ? AND pending_token IS NULL RETURNING `+syncColumns,
			token, sourceHash, destinationHash, now, sync.ID, generation)
	}
	sync, err = scanDocumentSync(row)
	if errors.Is(err, sql.ErrNoRows) {
		lookup, err = r.LookupDocumentSync(ctx, key)
		lookup.Status = "stale"
		return lookup, err
	}
	return model.DocumentSyncResult{Status: "ready", Mapping: sync}, err
}

// PrepareDocumentSyncCreate durably records the name used to rediscover a
// create request, and the title to apply once the destination ID is saved.
func (r *Repository) PrepareDocumentSyncCreate(ctx context.Context, token, title string) (model.DocumentSyncResult, error) {
	sync, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `UPDATE document_sync
		SET creation_name = ?, creation_title = ?
		WHERE pending_token = ? AND destination_id IS NULL AND creation_name IS NULL
		RETURNING `+syncColumns, "Sadoku sync "+rand.Text(), title, token))
	if !errors.Is(err, sql.ErrNoRows) {
		return model.DocumentSyncResult{Status: "create-ready", Mapping: sync}, err
	}
	sync, err = scanDocumentSync(r.DB.QueryRowContext(ctx, `SELECT `+syncColumns+` FROM document_sync
		WHERE pending_token = ? AND destination_id IS NULL AND creation_title = ?`, token, title))
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("conflict", "Cannot prepare creation. Check the token, destination, and intended title.")
	}
	return model.DocumentSyncResult{Status: "create-prepared", Mapping: sync}, err
}

func (r *Repository) RecordDocumentSyncCreateOperation(ctx context.Context, token, operationID string) (model.DocumentSyncResult, error) {
	sync, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `UPDATE document_sync
		SET pending_operation_id = ?
		WHERE pending_token = ? AND destination_id IS NULL AND creation_name IS NOT NULL
		AND (pending_operation_id IS NULL OR pending_operation_id = ?)
		RETURNING `+syncColumns, operationID, token, operationID))
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("conflict", "Cannot record the create operation. Check the token and operation ID.")
	}
	return model.DocumentSyncResult{Status: "create-recorded", Mapping: sync}, err
}

func (r *Repository) BindDocumentSync(ctx context.Context, token, destinationID, destinationHash string) (model.DocumentSyncResult, error) {
	sync, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `UPDATE document_sync
		SET destination_id = ?, pending_destination_hash = COALESCE(pending_destination_hash, NULLIF(?, ''))
		WHERE pending_token = ? AND (destination_id IS NULL OR destination_id = ?)
		AND (? = '' OR pending_destination_hash IS NULL OR pending_destination_hash = ?)
		AND NOT EXISTS (SELECT 1 FROM document_sync AS other
			WHERE other.service = document_sync.service AND other.destination_id = ? AND other.id <> document_sync.id)
		RETURNING `+syncColumns, destinationID, destinationHash, token, destinationID, destinationHash, destinationHash, destinationID))
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("conflict", "Cannot bind the destination to this pending operation. Check the token, destination ID, and pre-write fingerprint.")
	}
	return model.DocumentSyncResult{Status: "bound", Mapping: sync}, err
}

func (r *Repository) FinishDocumentSync(ctx context.Context, token, destinationHash string) (model.DocumentSyncResult, error) {
	sync, err := scanDocumentSync(r.DB.QueryRowContext(ctx, `UPDATE document_sync
		SET source_hash = pending_source_hash, destination_hash = ?, synced_at = ?,
			pending_token = NULL, pending_source_hash = NULL, pending_destination_hash = NULL, pending_since = NULL,
			creation_name = NULL, creation_title = NULL, pending_operation_id = NULL
		WHERE pending_token = ? AND destination_id IS NOT NULL AND pending_destination_hash IS NOT NULL
		RETURNING `+syncColumns, destinationHash, db.Now(), token))
	if errors.Is(err, sql.ErrNoRows) {
		err = usecase.Fail("conflict", "Cannot finish the operation. Check the token and record the destination's pre-write fingerprint.")
	}
	return model.DocumentSyncResult{Status: "finished", Mapping: sync}, err
}

func (r *Repository) CancelDocumentSync(ctx context.Context, token string) error {
	removed, err := r.DB.ExecContext(ctx, `DELETE FROM document_sync WHERE pending_token = ?
		AND synced_at IS NULL AND (destination_id IS NULL OR substr(target, 1, 3) = 'id:')`, token)
	if err != nil {
		return err
	}
	if count, err := removed.RowsAffected(); err != nil || count != 0 {
		return err
	}
	updated, err := r.DB.ExecContext(ctx, `UPDATE document_sync SET
		pending_token = NULL, pending_source_hash = NULL, pending_destination_hash = NULL, pending_since = NULL,
		pending_operation_id = NULL
		WHERE pending_token = ?`, token)
	if err != nil {
		return err
	}
	count, err := updated.RowsAffected()
	if err == nil && count == 0 {
		return usecase.Fail("not_found", "Pending sync operation not found.")
	}
	return err
}

// ForgetDocumentSync detaches an idle mapping. It does not access the remote
// document, and the expected generation and ID protect against a stale lookup.
func (r *Repository) ForgetDocumentSync(ctx context.Context, mappingID, generation int64, destinationID string) error {
	result, err := r.DB.ExecContext(ctx, `DELETE FROM document_sync
		WHERE id = ? AND generation = ? AND destination_id = ? AND pending_token IS NULL`,
		mappingID, generation, destinationID)
	if err != nil {
		return err
	}
	if count, err := result.RowsAffected(); err != nil || count == 1 {
		return err
	}
	return usecase.Fail("conflict", "Cannot forget the mapping. Check the mapping ID, destination ID, and generation, and resolve any pending operation first.")
}
