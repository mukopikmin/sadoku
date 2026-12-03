package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

func (r *Repository) FindDocument(ctx context.Context, path string) (model.Document, bool, error) {
	var document model.Document
	err := r.DB.QueryRowContext(ctx, "SELECT id,file_path,title FROM comment_document WHERE file_path=?", path).Scan(&document.ID, &document.FilePath, &document.DisplayTitle)
	if errors.Is(err, sql.ErrNoRows) {
		return document, false, nil
	}
	return document, err == nil, err
}

func (r *Repository) Ensure(ctx context.Context, path string) (model.Document, error) {
	now := db.Now()
	_, err := r.DB.ExecContext(ctx, "INSERT INTO comment_document(file_path,created_at,updated_at) VALUES(?,?,?) ON CONFLICT(file_path) DO NOTHING", path, now, now)
	if err != nil {
		return model.Document{}, err
	}
	var d model.Document
	err = r.DB.QueryRowContext(ctx, "SELECT id,file_path,title FROM comment_document WHERE file_path=?", path).Scan(&d.ID, &d.FilePath, &d.DisplayTitle)
	return d, err
}

func (r *Repository) EnsureMany(ctx context.Context, paths []string) ([]model.RegisteredDocument, error) {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	documents := []model.RegisteredDocument{}
	now := db.Now()
	for _, path := range paths {
		if _, err = tx.ExecContext(ctx, "INSERT INTO comment_document(file_path,created_at,updated_at) VALUES(?,?,?) ON CONFLICT(file_path) DO NOTHING", path, now, now); err != nil {
			return nil, err
		}
		var d model.RegisteredDocument
		if err = tx.QueryRowContext(ctx, "SELECT id,file_path,title,source_revision_id IS NOT NULL FROM comment_document WHERE file_path=?", path).Scan(&d.ID, &d.FilePath, &d.DisplayTitle, &d.HasSnapshot); err != nil {
			return nil, err
		}
		documents = append(documents, d)
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return documents, nil
}

func (r *Repository) Documents(ctx context.Context) ([]model.Document, error) {
	rows, err := r.DB.QueryContext(ctx, "SELECT id,file_path,title FROM comment_document ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	docs := []model.Document{}
	for rows.Next() {
		var d model.Document
		if err = rows.Scan(&d.ID, &d.FilePath, &d.DisplayTitle); err != nil {
			return nil, err
		}
		docs = append(docs, d)
	}
	return docs, rows.Err()
}

func (r *Repository) SetTitle(ctx context.Context, id int64, title *string) error {
	_, err := r.DB.ExecContext(ctx, "UPDATE comment_document SET title=?,updated_at=? WHERE id=?", title, db.Now(), id)
	return err
}

func (r *Repository) RegisterDocument(ctx context.Context, path string, title **string, tags *[]int64) (model.Document, error) {
	return r.saveDocumentAttributes(ctx, 0, path, title, tags)
}

// Omitted attributes are preserved, and all specified attributes commit together.
func (r *Repository) UpdateDocumentAttributes(ctx context.Context, id int64, title **string, tags *[]int64) (model.Document, error) {
	return r.saveDocumentAttributes(ctx, id, "", title, tags)
}

func (r *Repository) saveDocumentAttributes(ctx context.Context, id int64, path string, title **string, tags *[]int64) (model.Document, error) {
	var doc model.Document
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return doc, err
	}
	defer func() { _ = tx.Rollback() }()
	if id == 0 {
		var existing int64
		err = tx.QueryRowContext(ctx, "SELECT id FROM comment_document WHERE file_path=?", path).Scan(&existing)
		if err == nil {
			return doc, fmt.Errorf("Document is already registered: %d. Use `sadoku document update %d` to change its attributes.", existing, existing)
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return doc, err
		}
		now := db.Now()
		result, err := tx.ExecContext(ctx, "INSERT INTO comment_document(file_path,created_at,updated_at) VALUES(?,?,?)", path, now, now)
		if err != nil {
			return doc, err
		}
		id, err = result.LastInsertId()
		if err != nil {
			return doc, err
		}
	}
	err = tx.QueryRowContext(ctx, "SELECT id,file_path,title FROM comment_document WHERE id=?", id).Scan(&doc.ID, &doc.FilePath, &doc.DisplayTitle)
	if errors.Is(err, sql.ErrNoRows) {
		return doc, fmt.Errorf("Document not found: %d", id)
	}
	if err != nil {
		return doc, err
	}
	if title != nil {
		doc.DisplayTitle = *title
		if _, err = tx.ExecContext(ctx, "UPDATE comment_document SET title=?,updated_at=? WHERE id=?", *title, db.Now(), id); err != nil {
			return doc, err
		}
	}
	if tags != nil {
		for _, tagID := range *tags {
			var found int64
			err = tx.QueryRowContext(ctx, "SELECT id FROM document_tag WHERE id=?", tagID).Scan(&found)
			if errors.Is(err, sql.ErrNoRows) {
				return doc, fmt.Errorf("Tag %d not found.", tagID)
			}
			if err != nil {
				return doc, err
			}
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM document_tag_link WHERE document_id=?", id); err != nil {
			return doc, err
		}
		for _, tagID := range *tags {
			if _, err = tx.ExecContext(ctx, "INSERT INTO document_tag_link(document_id,tag_id) VALUES(?,?) ON CONFLICT DO NOTHING", id, tagID); err != nil {
				return doc, err
			}
		}
	}
	if err = tx.Commit(); err != nil {
		return doc, err
	}
	doc.Tags, err = r.Tags(ctx, id)
	return doc, err
}
