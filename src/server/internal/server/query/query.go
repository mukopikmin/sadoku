// Package query provides read-only views for the CLI and HTTP handlers.
package query

import "database/sql"

type Query struct {
	db *sql.DB
}

func New(db *sql.DB) *Query {
	return &Query{db: db}
}
