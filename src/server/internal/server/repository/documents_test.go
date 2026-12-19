package repository

import (
	"context"
	"errors"
	"testing"
)

func TestDirectoryRegistrationIsAtomicAndCancellable(t *testing.T) {
	r := testRepository(t)
	if _, err := r.DB.ExecContext(t.Context(), `CREATE TRIGGER reject_registration BEFORE INSERT ON comment_document WHEN NEW.file_path='reject.md' BEGIN SELECT RAISE(ABORT,'rejected'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := r.EnsureMany(context.Background(), []string{"first.md", "reject.md"}); err == nil {
		t.Fatal("accepted failed batch")
	}
	documents, err := r.Documents(t.Context())
	if err != nil || len(documents) != 0 {
		t.Fatalf("partial registration: %+v %v", documents, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err = r.EnsureMany(ctx, []string{"cancelled.md"}); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled registration: %v", err)
	}
	registered, err := r.EnsureMany(context.Background(), []string{"second.md", "first.md"})
	if err != nil || len(registered) != 2 || registered[0].FilePath != "second.md" || registered[1].FilePath != "first.md" {
		t.Fatalf("batch order: %+v %v", registered, err)
	}
}

func TestDocumentAttributesHonorCanceledContext(t *testing.T) {
	r := testRepository(t)
	doc, err := r.RegisterDocument(t.Context(), "original.md", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := r.RegisterDocument(ctx, "canceled.md", nil, nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("registration error = %v", err)
	}
	title := "changed"
	titleValue := &title
	if _, err := r.UpdateDocumentAttributes(ctx, doc.ID, &titleValue, nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("update error = %v", err)
	}
	documents, err := r.Documents(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(documents) != 1 || documents[0].ID != doc.ID || documents[0].DisplayTitle != nil {
		t.Fatalf("canceled operations changed documents: %#v", documents)
	}
}
