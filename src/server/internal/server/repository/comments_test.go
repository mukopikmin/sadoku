package repository

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/mattn/go-sqlite3"
	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func TestCanceledSaveRollsBackCommentsAndRevisionsWithoutNotification(t *testing.T) {
	r := testRepository(t)
	doc, err := r.Ensure(t.Context(), "document.md")
	if err != nil {
		t.Fatal(err)
	}
	if err := r.InitializeSnapshot(t.Context(), doc.ID, "original"); err != nil {
		t.Fatal(err)
	}
	comments, _, err := model.ChangeComment("CreateComment", model.Comments{FilePath: doc.FilePath}, model.CommentInput{StartLine: 1, EndLine: 1, Body: "original review"}, "original", db.Now())
	if err != nil {
		t.Fatal(err)
	}
	if err := r.SaveComments(t.Context(), doc.ID, comments); err != nil {
		t.Fatal(err)
	}
	notification, err := r.CommentsNotificationPath(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(notification)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	conn, err := r.DB.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	err = conn.Raw(func(raw any) error {
		return raw.(*sqlite3.SQLiteConn).RegisterFunc("cancel_save", func() int {
			cancel()
			return 0
		}, false)
	})
	closeErr := conn.Close()
	if err != nil || closeErr != nil {
		t.Fatalf("install cancellation callback: %v %v", err, closeErr)
	}
	// Cancel after a replacement row was inserted, after deleting the original
	// comments and recording a new revision inside the same transaction.
	if _, err := r.DB.ExecContext(t.Context(), `CREATE TRIGGER cancel_comment_save AFTER INSERT ON comment BEGIN SELECT cancel_save(); END`); err != nil {
		t.Fatal(err)
	}
	comments, err = r.ReadComments(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	changed := "changed"
	comments.SourceSnapshot = &changed
	comments.Comments[0].Body = "changed review"
	err = r.SaveComments(ctx, doc.ID, comments)
	if !errors.Is(ctx.Err(), context.Canceled) || (!errors.Is(err, context.Canceled) && !errors.Is(err, sql.ErrTxDone)) {
		t.Fatalf("save error = %v, context = %v", err, ctx.Err())
	}
	saved, err := r.ReadComments(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	if saved.SourceSnapshot == nil || *saved.SourceSnapshot != "original" || len(saved.Comments) != 1 || saved.Comments[0].Body != "original review" {
		t.Fatalf("canceled transaction changed data: %+v", saved)
	}
	revisions, err := r.Revisions(t.Context(), doc.ID)
	if err != nil || len(revisions) != 1 {
		t.Fatalf("canceled transaction added revisions: %+v %v", revisions, err)
	}
	after, err := os.ReadFile(notification)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatalf("canceled transaction emitted a notification: %q %v", after, err)
	}
}

func TestStatisticsUsesTheFileOpenedBySQLite(t *testing.T) {
	r := testRepository(t)
	info, err := os.Stat(r.Path)
	if err != nil {
		t.Fatal(err)
	}
	r.Path = filepath.Join(t.TempDir(), "missing.sqlite3")
	stats, err := r.Statistics(t.Context(), true)
	if err != nil || stats.DatabaseSize == nil || *stats.DatabaseSize != info.Size() {
		t.Fatalf("statistics for the open database file = %+v, %v", stats, err)
	}
}

func TestStatisticsKeepsCountsWhenFileSizeIsUnavailable(t *testing.T) {
	database, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	database.SetMaxOpenConns(1)
	if err := db.Migrate(database); err != nil {
		t.Fatal(err)
	}
	r := &Repository{DB: database}
	if _, err := r.Ensure(t.Context(), "document.md"); err != nil {
		t.Fatal(err)
	}
	stats, err := r.Statistics(t.Context(), true)
	if err != nil || stats.DocumentCount != 1 || stats.DatabaseSize != nil {
		t.Fatalf("statistics with missing file size = %+v, %v", stats, err)
	}
}

func TestCommittedSavePublishesNotificationAfterCancellation(t *testing.T) {
	r := testRepository(t)
	doc, err := r.Ensure(t.Context(), "document.md")
	if err != nil {
		t.Fatal(err)
	}
	comments, _, err := model.ChangeComment("CreateComment", model.Comments{FilePath: doc.FilePath}, model.CommentInput{StartLine: 1, EndLine: 1, Body: "review"}, "original", db.Now())
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	conn, err := r.DB.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	err = conn.Raw(func(raw any) error {
		raw.(*sqlite3.SQLiteConn).RegisterCommitHook(func() int {
			cancel()
			return 0
		})
		return nil
	})
	closeErr := conn.Close()
	if err != nil || closeErr != nil {
		t.Fatalf("install commit callback: %v %v", err, closeErr)
	}
	// Force notification lookup through PRAGMA database_list, which needs a live
	// SQL context even though the original request was canceled at commit time.
	r.Path = ""
	if err := r.SaveComments(ctx, doc.ID, comments); err != nil {
		t.Fatalf("committed save: %v", err)
	}
	if !errors.Is(ctx.Err(), context.Canceled) {
		t.Fatal("commit callback did not cancel the request")
	}
	path, err := r.CommentsNotificationPath(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil || len(data) == 0 {
		t.Fatalf("committed change did not publish a notification: %q %v", data, err)
	}
}

func TestCommentsAndRevisionsRollbackTogether(t *testing.T) {
	r := testRepository(t)
	doc, err := r.Ensure(t.Context(), "document.md")
	if err != nil {
		t.Fatal(err)
	}
	if err = r.InitializeSnapshot(t.Context(), doc.ID, "original"); err != nil {
		t.Fatal(err)
	}
	if err = r.InitializeSnapshot(t.Context(), doc.ID, "ignored"); err != nil {
		t.Fatal(err)
	}
	comments, _, err := model.ChangeComment("CreateComment", model.Comments{FilePath: doc.FilePath}, model.CommentInput{StartLine: 1, EndLine: 1, Body: "review"}, "original", db.Now())
	if err != nil {
		t.Fatal(err)
	}
	if err = r.SaveComments(t.Context(), doc.ID, comments); err != nil {
		t.Fatal(err)
	}
	notification, err := r.CommentsNotificationPath(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(notification)
	if err != nil || len(before) == 0 {
		t.Fatalf("missing committed-change notification: %q %v", before, err)
	}
	comments, err = r.ReadComments(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	changed := "changed"
	comments.SourceSnapshot = &changed
	comments.Comments[0].Author.Type = "invalid"
	if err = r.SaveComments(t.Context(), doc.ID, comments); err == nil {
		t.Fatal("accepted invalid author")
	}
	after, err := os.ReadFile(notification)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatalf("failed transaction emitted a notification: %q %v", after, err)
	}
	saved, err := r.ReadComments(t.Context(), doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	if saved.SourceSnapshot == nil || *saved.SourceSnapshot != "original" || len(saved.Comments) != 1 || saved.Comments[0].Author.Type != "human" {
		t.Fatalf("failed save changed data: %+v", saved)
	}
	revisions, err := r.Revisions(t.Context(), doc.ID)
	if err != nil || len(revisions) != 1 {
		t.Fatalf("failed save added revisions: %+v %v", revisions, err)
	}
	if err = r.RecordRevision(t.Context(), doc.ID, "original"); err != nil {
		t.Fatal(err)
	}
	revisions, err = r.Revisions(t.Context(), doc.ID)
	if err != nil || len(revisions) != 1 {
		t.Fatal("unchanged revision duplicated", err)
	}
}

func TestSaveCommentsRejectsStaleChangesAcrossConnections(t *testing.T) {
	first := testRepository(t)
	database, err := db.Open(first.Path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	second := &Repository{DB: database, Path: first.Path}
	ctx := t.Context()
	doc, err := first.Ensure(ctx, "document.md")
	if err != nil {
		t.Fatal(err)
	}
	read := func(repo *Repository) model.Comments {
		t.Helper()
		comments, err := repo.ReadComments(ctx, doc.ID)
		if err != nil {
			t.Fatal(err)
		}
		return comments
	}
	add := func(comments model.Comments, body string) model.Comments {
		t.Helper()
		next, _, err := model.ChangeComment("CreateComment", comments, model.CommentInput{StartLine: 1, EndLine: 1, Body: body}, "source", db.Now())
		if err != nil {
			t.Fatal(err)
		}
		return next
	}
	cli := add(read(first), "From CLI")
	preview := add(read(second), "From preview")
	if err := second.SaveComments(ctx, doc.ID, preview); err != nil {
		t.Fatal(err)
	}
	var failure *usecase.Failure
	if err := first.SaveComments(ctx, doc.ID, cli); !errors.As(err, &failure) || failure.Kind != "aborted" {
		t.Fatalf("stale save returned %v", err)
	}
	latest := read(first)
	if len(latest.Comments) != 1 || latest.Comments[0].Body != "From preview" {
		t.Fatalf("stale save changed persisted comments: %+v", latest.Comments)
	}
	if err := first.SaveComments(ctx, doc.ID, add(latest, "From CLI")); err != nil {
		t.Fatal(err)
	}
	saved := read(second).Comments
	if len(saved) != 2 || saved[0].Body != "From preview" || saved[1].Body != "From CLI" {
		t.Fatalf("retry lost comments: %+v", saved)
	}
}
