package query_test

import (
	"path/filepath"
	"testing"

	"github.com/mattn/go-sqlite3"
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

	// Repeated entries in the preview must not multiply the underlying thread count.
	target := model.CommentTarget{DocumentID: first.ID, StorageID: canonical.ID}
	repeated, err := q.PreviewDocuments(ctx, []model.Document{first, first}, []model.CommentTarget{target, target})
	if err != nil {
		t.Fatal(err)
	}
	for _, doc := range repeated {
		if doc.CommentProgress == nil || doc.CommentProgress.Total != 1 {
			t.Errorf("repeated document progress: %+v", doc.CommentProgress)
		}
	}
	without, err := q.PreviewDocuments(ctx, docs, nil)
	if err != nil || without[0].CommentProgress != nil || without[1].CommentProgress != nil {
		t.Errorf("previous progress retained when omitted: %+v, %v", without, err)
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

func TestDocumentAttributesShareOneSnapshot(t *testing.T) {
	for _, operation := range []string{"list", "inspect"} {
		t.Run(operation, func(t *testing.T) {
			ctx := t.Context()
			path := filepath.Join(t.TempDir(), "test.sqlite3")
			reader, err := db.Open(path)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = reader.Close() })
			if _, err := reader.ExecContext(ctx, "PRAGMA journal_mode=WAL"); err != nil {
				t.Fatal(err)
			}
			writer, err := db.Open(path)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = writer.Close() })
			repo := &repository.Repository{DB: writer}
			before, after := "before", "after"
			title := &before
			doc, err := repo.RegisterDocument(ctx, "document.md", &title, nil)
			if err != nil {
				t.Fatal(err)
			}
			tag, err := repo.SaveTag(ctx, model.Tag{Name: "new", BackgroundColor: "#123456"})
			if err != nil {
				t.Fatal(err)
			}

			// Commit both changes on the other connection while SQLite reads the old title.
			conn, err := reader.Conn(ctx)
			if err != nil {
				t.Fatal(err)
			}
			err = conn.Raw(func(raw any) error {
				return raw.(*sqlite3.SQLiteConn).RegisterFunc("change_attributes", func(value string) (string, error) {
					next := &after
					_, err := repo.UpdateDocumentAttributes(ctx, doc.ID, &next, &[]int64{tag.ID})
					return value, err
				}, false)
			})
			closeErr := conn.Close()
			if err != nil || closeErr != nil {
				t.Fatalf("register update: %v %v", err, closeErr)
			}
			if _, err := reader.ExecContext(ctx, `CREATE TEMP VIEW comment_document AS
				SELECT id, file_path, change_attributes(title) AS title FROM main.comment_document`); err != nil {
				t.Fatal(err)
			}
			q := query.New(reader)
			var got model.Document
			if operation == "list" {
				docs, err := q.ListDocuments(ctx)
				if err != nil || len(docs) != 1 {
					t.Fatalf("list: %+v, %v", docs, err)
				}
				got = docs[0]
			} else {
				var found bool
				got, found, err = q.InspectDocument(ctx, doc.ID)
				if err != nil || !found {
					t.Fatalf("inspect: found=%t, %v", found, err)
				}
			}
			if got.DisplayTitle == nil || *got.DisplayTitle != before || got.Tags == nil || len(got.Tags) != 0 {
				t.Fatalf("expected old title and no tags, got %+v", got)
			}
			current, found, err := query.New(writer).InspectDocument(ctx, doc.ID)
			if err != nil || !found || current.DisplayTitle == nil || *current.DisplayTitle != after || len(current.Tags) != 1 {
				t.Fatalf("expected both changes to be committed: %+v, %v", current, err)
			}
		})
	}
}
