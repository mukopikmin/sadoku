package repository

import (
	"context"
	"database/sql"

	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

type Repository struct {
	DB   *sql.DB
	Path string
}

func remove(ctx context.Context, database *sql.DB, query string, args []any, name string) error {
	res, err := database.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err == nil && n == 0 {
		return usecase.Fail("not_found", name+" not found.")
	}
	return err
}
