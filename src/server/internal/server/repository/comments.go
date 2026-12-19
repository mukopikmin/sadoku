package repository

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (r *Repository) ReadComments(ctx context.Context, id int64) (model.Comments, error) {
	doc := model.Comments{Comments: []model.Comment{}}
	tx, err := r.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return doc, err
	}
	defer func() { _ = tx.Rollback() }()
	err = tx.QueryRowContext(ctx, `SELECT file_path,comment_version,
		(SELECT markdown FROM document_revision WHERE id=d.source_revision_id),
		(SELECT markdown FROM document_revision WHERE id=d.previous_source_revision_id)
		FROM comment_document d WHERE id=?`, id).Scan(&doc.FilePath, &doc.Version, &doc.SourceSnapshot, &doc.PreviousSourceSnapshot)
	if err != nil {
		return doc, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT id,local_id,body,author_type,start_line,end_line,original_start_line,original_end_line,created_at,updated_at,resolved,stale,resolved_at,resolved_by_type,source_hash,source_text,source_deleted FROM comment WHERE document_id=? ORDER BY local_id`, id)
	if err != nil {
		return doc, err
	}
	defer func() { _ = rows.Close() }()
	commentIndex := make(map[int64]int)
	for rows.Next() {
		var c model.Comment
		var internal int64
		var resolver *string
		err = rows.Scan(&internal, &c.ID, &c.Body, &c.Author.Type, &c.StartLine, &c.EndLine, &c.OriginalStartLine, &c.OriginalEndLine, &c.CreatedAt, &c.UpdatedAt, &c.Resolved, &c.Stale, &c.ResolvedAt, &resolver, &c.SourceHash, &c.SourceText, &c.SourceDeleted)
		if err != nil {
			return doc, err
		}
		if resolver != nil {
			c.ResolvedBy = &model.Author{Type: *resolver}
		}
		c.Replies = []model.Reply{}
		commentIndex[internal] = len(doc.Comments)
		doc.Comments = append(doc.Comments, c)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return doc, err
	}
	if len(doc.Comments) != 0 {
		replies, err := tx.QueryContext(ctx, `SELECT r.comment_id,r.local_id,r.body,r.author_type,r.created_at,r.updated_at,r.review_requested
			FROM comment c JOIN comment_reply r ON r.comment_id=c.id
			WHERE c.document_id=? ORDER BY c.local_id,r.local_id`, id)
		if err != nil {
			return doc, err
		}
		defer func() { _ = replies.Close() }()
		for replies.Next() {
			var internal int64
			var reply model.Reply
			if err = replies.Scan(&internal, &reply.ID, &reply.Body, &reply.Author.Type, &reply.CreatedAt, &reply.UpdatedAt, &reply.ReviewRequested); err != nil {
				return doc, err
			}
			c := &doc.Comments[commentIndex[internal]]
			c.Replies = append(c.Replies, reply)
		}
		if err := replies.Err(); err != nil {
			return doc, err
		}
	}
	return doc, tx.Commit()
}
func (r *Repository) SaveComments(ctx context.Context, id int64, doc model.Comments) error {
	return r.writeComments(ctx, id, doc.Version, doc.SourceSnapshot, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "DELETE FROM comment WHERE document_id=?", id); err != nil {
			return err
		}
		for _, c := range doc.Comments {
			internal, err := insertComment(ctx, tx, id, c)
			if err != nil {
				return err
			}
			for _, reply := range c.Replies {
				if err := insertReply(ctx, tx, internal, reply); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func insertComment(ctx context.Context, tx *sql.Tx, id int64, c model.Comment) (int64, error) {
	var resolver *string
	if c.ResolvedBy != nil {
		resolver = &c.ResolvedBy.Type
	}
	res, e := tx.ExecContext(ctx, `INSERT INTO comment(document_id,local_id,body,author_type,start_line,end_line,original_start_line,original_end_line,created_at,updated_at,resolved,stale,resolved_at,resolved_by_type,source_hash,source_text,source_deleted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, c.ID, c.Body, c.Author.Type, c.StartLine, c.EndLine, c.OriginalStartLine, c.OriginalEndLine, c.CreatedAt, c.UpdatedAt, c.Resolved, c.Stale, c.ResolvedAt, resolver, c.SourceHash, c.SourceText, c.SourceDeleted)
	if e != nil {
		return 0, e
	}
	return res.LastInsertId()
}

func insertReply(ctx context.Context, tx *sql.Tx, internal int64, reply model.Reply) error {
	_, err := tx.ExecContext(ctx, "INSERT INTO comment_reply(comment_id,local_id,body,author_type,created_at,updated_at,review_requested) VALUES(?,?,?,?,?,?,?)", internal, reply.ID, reply.Body, reply.Author.Type, reply.CreatedAt, reply.UpdatedAt, reply.ReviewRequested)
	return err
}

func (r *Repository) writeComments(ctx context.Context, id, version int64, snapshot *string, write func(*sql.Tx) error) error {
	tx, err := r.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var source string
	var old *string
	// Acquire the write lock and compare the version before changing any rows.
	err = tx.QueryRowContext(ctx, `UPDATE comment_document
		SET comment_version=comment_version+1,updated_at=?
		WHERE id=? AND comment_version=?
		RETURNING file_path,(SELECT markdown FROM document_revision WHERE id=source_revision_id)`, db.Now(), id, version).Scan(&source, &old)
	if errors.Is(err, sql.ErrNoRows) {
		return usecase.Fail("aborted", "Comments changed. Reload them and retry.")
	}
	if err != nil {
		return err
	}
	if snapshot != nil && (old == nil || *snapshot != *old) {
		revID, err := recordLatest(ctx, tx, id, *snapshot)
		if err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "UPDATE comment_document SET previous_source_revision_id=source_revision_id,source_revision_id=? WHERE id=?", revID, id); err != nil {
			return err
		}
	}
	if err := write(tx); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	// Once committed, publish the change even if the requesting client disconnects.
	notificationCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := r.notifyCommentsChanged(notificationCtx, source); err != nil {
		return &usecase.CommentNotificationError{Err: err}
	}
	return nil
}

func (r *Repository) CommentProgress(ctx context.Context, ids []int64) (map[int64]model.CommentProgress, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	// Pass the IDs together to keep the query scoped to the session without a
	// separate round trip per document or a bound parameter for every ID.
	encodedIDs, err := json.Marshal(ids)
	if err != nil {
		return nil, err
	}
	rows, err := r.DB.QueryContext(ctx, `
		SELECT document_id, COUNT(*), COUNT(*) FILTER (WHERE resolved = 1)
		FROM comment
		WHERE document_id IN (SELECT value FROM json_each(?))
		GROUP BY document_id`, string(encodedIDs))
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
	return counts, rows.Err()
}

func (r *Repository) CommentsNotificationDirectory(ctx context.Context) (string, error) {
	databasePath := r.Path
	if databasePath == "" {
		var sequence int
		var name string
		if err := r.DB.QueryRowContext(ctx, "PRAGMA database_list").Scan(&sequence, &name, &databasePath); err != nil {
			return "", err
		}
	}
	directory := filepath.Join(filepath.Dir(databasePath), "notifications")
	if err := os.MkdirAll(directory, 0700); err != nil {
		return "", err
	}
	return directory, nil
}

// The filename matches the original TypeScript backend, so changes made by
// another process (including an older installed CLI) reach the same stream.
func (r *Repository) CommentsNotificationSourcePath(ctx context.Context, source string) (string, error) {
	directory, err := r.CommentsNotificationDirectory(ctx)
	if err != nil {
		return "", err
	}
	return filepath.Join(directory, model.HashSource(source)+".changed"), nil
}

func (r *Repository) CommentsNotificationPath(ctx context.Context, id int64) (string, error) {
	var source string
	if err := r.DB.QueryRowContext(ctx, "SELECT file_path FROM comment_document WHERE id=?", id).Scan(&source); err != nil {
		return "", err
	}
	return r.CommentsNotificationSourcePath(ctx, source)
}

func (r *Repository) notifyCommentsChanged(ctx context.Context, source string) error {
	path, err := r.CommentsNotificationSourcePath(ctx, source)
	if err != nil {
		return err
	}
	// Publish only after committing the complete comment transaction. Watching
	// the parent directory also observes this atomic replacement on every OS.
	return config.AtomicWrite(path, []byte(rand.Text()), 0600)
}
