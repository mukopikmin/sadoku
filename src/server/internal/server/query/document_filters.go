package query

import (
	"context"
	"database/sql"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func (q *Query) DocumentFilter(ctx context.Context) (*model.DocumentFilter, error) {
	rows, err := q.db.QueryContext(ctx, `
		SELECT f.query, t.id, t.name, t.background_color
		FROM document_filter f
		LEFT JOIN document_filter_tag l ON l.filter_id = f.id
		LEFT JOIN document_tag t ON t.id = l.tag_id
		WHERE f.id = ? ORDER BY t.name, t.id`, model.SavedDocumentFilterID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var filter *model.DocumentFilter
	for rows.Next() {
		var query string
		var tagID sql.NullInt64
		var tagName, color sql.NullString
		if err := rows.Scan(&query, &tagID, &tagName, &color); err != nil {
			return nil, err
		}
		if filter == nil {
			filter = &model.DocumentFilter{Query: query}
		}
		if tagID.Valid {
			filter.Tags = append(filter.Tags, model.Tag{ID: tagID.Int64, Name: tagName.String, BackgroundColor: color.String})
		}
	}
	return filter, rows.Err()
}
