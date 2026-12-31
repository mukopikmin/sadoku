package repository

import "testing"

func TestRevisionsAreScopedAndBoundedWithoutChangingHistory(t *testing.T) {
	r := testRepository(t)
	one, _ := r.Ensure(t.Context(), "one.md")
	two, _ := r.Ensure(t.Context(), "two.md")
	for i := 0; i < 23; i++ {
		if err := r.RecordRevision(t.Context(), one.ID, string(rune('a'+i))); err != nil {
			t.Fatal(err)
		}
	}
	revisions, err := r.Revisions(t.Context(), one.ID)
	if err != nil || len(revisions) != 20 {
		t.Fatalf("revision count %d: %v", len(revisions), err)
	}
	for i, revision := range revisions {
		if i > 0 && revision.ID >= revisions[i-1].ID {
			t.Fatal("history not newest first")
		}
		if _, err = r.Revision(t.Context(), two.ID, revision.ID); err == nil {
			t.Fatal("read another document's revision")
		}
	}
	oldest, err := r.Revision(t.Context(), one.ID, revisions[len(revisions)-1].ID)
	if err != nil || oldest.PreviousMarkdown == nil || *oldest.PreviousMarkdown != "c" {
		t.Fatalf("lost predecessor outside list: %+v %v", oldest, err)
	}
	again, err := r.Revisions(t.Context(), one.ID)
	if err != nil || len(again) != 20 || again[0].ID != revisions[0].ID {
		t.Fatal("reads advanced history", err)
	}
}
