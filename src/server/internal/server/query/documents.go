package query

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func (q *Query) ListDocuments(ctx context.Context) ([]model.Document, error) {
	return q.registeredDocuments(ctx, nil)
}

func (q *Query) InspectDocument(ctx context.Context, id int64) (model.Document, bool, error) {
	docs, err := q.registeredDocuments(ctx, &id)
	if err != nil || len(docs) == 0 {
		return model.Document{}, false, err
	}
	return docs[0], true, nil
}

// Title and tags can change in one commit. Read both from the same SQLite snapshot.
func (q *Query) registeredDocuments(ctx context.Context, id *int64) ([]model.Document, error) {
	statement := `
		SELECT d.id,d.file_path,d.title,t.id,COALESCE(t.name,''),COALESCE(t.background_color,''),
			COALESCE(t.created_at,''),COALESCE(t.updated_at,'')
		FROM comment_document d
		LEFT JOIN document_tag_link l ON l.document_id=d.id
		LEFT JOIN document_tag t ON t.id=l.tag_id`
	var args []any
	if id != nil {
		statement += " WHERE d.id=?"
		args = append(args, *id)
	}
	rows, err := q.db.QueryContext(ctx, statement+" ORDER BY d.id,t.name", args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	docs := []model.Document{}
	for rows.Next() {
		var doc model.Document
		var tag model.Tag
		var tagID sql.NullInt64
		if err := rows.Scan(&doc.ID, &doc.FilePath, &doc.DisplayTitle,
			&tagID, &tag.Name, &tag.BackgroundColor, &tag.CreatedAt, &tag.UpdatedAt); err != nil {
			return nil, err
		}
		if len(docs) == 0 || docs[len(docs)-1].ID != doc.ID {
			doc.Tags = []model.Tag{}
			docs = append(docs, doc)
		}
		if tagID.Valid {
			tag.ID = tagID.Int64
			current := &docs[len(docs)-1]
			current.Tags = append(current.Tags, tag)
		}
	}
	return docs, rows.Err()
}

func (q *Query) DocumentByID(ctx context.Context, id int64) (model.Document, bool, error) {
	var doc model.Document
	err := q.db.QueryRowContext(ctx, "SELECT id,file_path,title FROM comment_document WHERE id=?", id).
		Scan(&doc.ID, &doc.FilePath, &doc.DisplayTitle)
	if errors.Is(err, sql.ErrNoRows) {
		return doc, false, nil
	}
	return doc, err == nil, err
}

// PreviewDocuments fills a private session snapshot without changing its order.
// A nil target list skips comment progress entirely.
func (q *Query) PreviewDocuments(ctx context.Context, docs []model.Document, targets []model.CommentTarget) ([]model.Document, error) {
	if err := q.loadPreviewAttributes(ctx, docs); err != nil {
		return nil, err
	}
	if len(targets) == 0 {
		for i := range docs {
			docs[i].CommentProgress = nil
		}
		return docs, nil
	}
	encoded, err := json.Marshal(targets)
	if err != nil {
		return nil, err
	}
	// A GitHub source can be registered by another process after preview startup.
	// Resolve uncached identities in the same query without creating any rows.
	rows, err := q.db.QueryContext(ctx, `
		WITH targets AS (
			SELECT DISTINCT value->>'DocumentID' AS id,
				COALESCE(NULLIF(value->>'StorageID', 0),
					(SELECT id FROM comment_document WHERE file_path = value->>'Source')) AS storage_id
			FROM json_each(?)
		)
		SELECT targets.id, COUNT(*), COUNT(*) FILTER (WHERE c.resolved = 1)
		FROM targets JOIN comment c ON c.document_id = targets.storage_id
		GROUP BY targets.id`, string(encoded))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	counts := make(map[int64]model.CommentProgress)
	for rows.Next() {
		var id int64
		var progress model.CommentProgress
		if err := rows.Scan(&id, &progress.Total, &progress.Resolved); err != nil {
			return nil, err
		}
		counts[id] = progress
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range docs {
		progress := counts[docs[i].ID]
		docs[i].CommentProgress = &progress
	}
	return docs, nil
}

// Pass IDs as one parameter so large previews stay within SQLite's variable limit.
func (q *Query) loadPreviewAttributes(ctx context.Context, docs []model.Document) error {
	if len(docs) == 0 {
		return nil
	}
	ids := make([]int64, len(docs))
	for i := range docs {
		ids[i] = docs[i].ID
		docs[i].Tags = []model.Tag{}
	}
	encoded, err := json.Marshal(ids)
	if err != nil {
		return err
	}
	rows, err := q.db.QueryContext(ctx, `
		SELECT docs.key,d.title,t.id,COALESCE(t.name,''),COALESCE(t.background_color,''),
			COALESCE(t.created_at,''),COALESCE(t.updated_at,'')
		FROM json_each(?) docs
		LEFT JOIN comment_document d ON d.id=docs.value
		LEFT JOIN document_tag_link l ON l.document_id=d.id
		LEFT JOIN document_tag t ON t.id=l.tag_id
		ORDER BY docs.key,t.name`, string(encoded))
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var index int
		var tag model.Tag
		var title *string
		var tagID sql.NullInt64
		if err := rows.Scan(&index, &title, &tagID, &tag.Name, &tag.BackgroundColor, &tag.CreatedAt, &tag.UpdatedAt); err != nil {
			return err
		}
		docs[index].DisplayTitle = title
		if tagID.Valid {
			tag.ID = tagID.Int64
			docs[index].Tags = append(docs[index].Tags, tag)
		}
	}
	return rows.Err()
}
