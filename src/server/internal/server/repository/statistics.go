package repository

import (
	"context"
	"os"
)

func (r *Repository) Statistics(ctx context.Context) (any, error) {
	var documents, human, bot int64
	if err := r.DB.QueryRowContext(ctx, "SELECT COUNT(*) FROM comment_document").Scan(&documents); err != nil {
		return nil, err
	}
	if err := r.DB.QueryRowContext(ctx, "SELECT COUNT(CASE WHEN author_type='human' THEN 1 END),COUNT(CASE WHEN author_type='bot' THEN 1 END) FROM comment").Scan(&human, &bot); err != nil {
		return nil, err
	}
	var size int64
	if info, err := os.Stat(r.Path); err == nil {
		size = info.Size()
	}
	return map[string]any{"documentCount": documents, "commentCount": map[string]int64{"human": human, "bot": bot}, "databaseSize": size}, nil
}
