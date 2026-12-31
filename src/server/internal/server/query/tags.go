package query

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func (q *Query) ListTags(ctx context.Context) ([]model.Tag, error) {
	rows, err := q.db.QueryContext(ctx, `
		SELECT t.id,t.name,t.background_color,COUNT(l.document_id),t.created_at,t.updated_at
		FROM document_tag t LEFT JOIN document_tag_link l ON l.tag_id=t.id
		GROUP BY t.id ORDER BY t.name`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []model.Tag{}
	for rows.Next() {
		var t model.Tag
		if err = rows.Scan(&t.ID, &t.Name, &t.BackgroundColor, &t.DocumentCount, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, t)
	}
	return list, rows.Err()
}
