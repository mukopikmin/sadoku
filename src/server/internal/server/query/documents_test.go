package query_test

import (
	"path/filepath"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/query"
	"github.com/mukopikmin/sadoku/internal/server/repository"
)

func TestDocumentViews(t *testing.T) {
	ctx := t.Context()
	database, err := db.Open(filepath.Join(t.TempDir(), "test.sqlite3"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	repo := &repository.Repository{DB: database}
	register := func(path string) model.Document {
		t.Helper()
		doc, err := repo.Ensure(ctx, path)
		if err != nil {
			t.Fatal(err)
		}
		return doc
	}
	first := register("first.md")
	second := register("second.md")
	_, err = repo.ReplaceTagReferences(ctx, first.ID, []model.TagReference{{Name: "Zebra"}, {Name: "Apple"}})
	if err != nil {
		t.Fatal(err)
	}
	q := query.New(database)
	second.Deleted = true
	preview := func() []model.Document {
		t.Helper()
		docs, err := q.PreviewDocuments(ctx, []model.Document{second, first}, []model.CommentTarget{
			{DocumentID: second.ID, Source: "missing.md"},
			{DocumentID: first.ID, Source: "canonical.md"},
		})
		if err != nil {
			t.Fatal(err)
		}
		return docs
	}
	before := preview()
	if len(before) != 2 || before[1].CommentProgress == nil || before[1].CommentProgress.Total != 0 {
		t.Fatalf("unregistered comment source: %+v", before)
	}
	// A source registered after the preview started is visible on the next read.
	canonical := register("canonical.md")
	comments, _, err := model.ChangeComment("CreateComment", model.Comments{FilePath: canonical.FilePath},
		model.CommentInput{StartLine: 1, EndLine: 1, Body: "review"}, "text", db.Now())
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.SaveComments(ctx, canonical.ID, comments); err != nil {
		t.Fatal(err)
	}
	if _, err := database.ExecContext(ctx, "PRAGMA query_only=ON"); err != nil {
		t.Fatal(err)
	}
	docs := preview()
	if len(docs) != 2 || !docs[0].Deleted || docs[0].ID != second.ID || docs[1].ID != first.ID {
		t.Fatalf("preview scope or order changed: %+v", docs)
	}
	if docs[0].Tags == nil || len(docs[0].Tags) != 0 || docs[0].CommentProgress == nil || *docs[0].CommentProgress != (model.CommentProgress{}) {
		t.Fatalf("empty metadata: %+v", docs[0])
	}
	if tags := docs[1].Tags; len(tags) != 2 || tags[0].Name != "Apple" || tags[1].Name != "Zebra" {
		t.Fatalf("tag order: %+v", tags)
	}
	if progress := docs[1].CommentProgress; progress == nil || *progress != (model.CommentProgress{Total: 1}) {
		t.Fatalf("canonical progress: %+v", progress)
	}

	all, err := q.ListDocuments(ctx)
	if err != nil || len(all) != 3 || all[0].ID != first.ID || len(all[0].Tags) != 2 || all[0].CommentProgress != nil {
		t.Fatalf("registered documents: %+v, %v", all, err)
	}
	doc, found, err := q.InspectDocument(ctx, first.ID)
	if err != nil || !found || len(doc.Tags) != 2 || doc.ID != first.ID {
		t.Fatalf("inspect: %+v, %v", doc, err)
	}
	if _, found, err := q.InspectDocument(ctx, 999); err != nil || found {
		t.Fatalf("unknown document: found=%t, %v", found, err)
	}
}
