package repository

import (
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/query"
)

func TestTagReplacementIsAtomic(t *testing.T) {
	r := testRepository(t)
	one, err := r.Ensure(t.Context(), "one.md")
	if err != nil {
		t.Fatal(err)
	}
	two, err := r.Ensure(t.Context(), "two.md")
	if err != nil {
		t.Fatal(err)
	}
	tags, err := r.ReplaceTagReferences(t.Context(), one.ID, []model.TagReference{{Name: "API"}})
	if err != nil || len(tags) != 1 {
		t.Fatalf("initial replacement: %+v %v", tags, err)
	}
	tagID := tags[0].ID
	if _, err = r.ReplaceTagReferences(t.Context(), two.ID, []model.TagReference{{ID: tagID}}); err != nil {
		t.Fatal(err)
	}
	all, err := query.New(r.DB).ListTags(t.Context())
	if err != nil || len(all) != 1 || all[0].DocumentCount != 2 {
		t.Fatalf("tag count %+v %v", all, err)
	}
	if _, err = r.ReplaceTagReferences(t.Context(), one.ID, []model.TagReference{{Name: "must rollback"}, {ID: 9999}}); err == nil {
		t.Fatal("accepted nonexistent tag")
	}
	all, err = query.New(r.DB).ListTags(t.Context())
	if err != nil || len(all) != 1 || all[0].ID != tagID || all[0].DocumentCount != 2 {
		t.Fatalf("failed replacement changed tags or links: %+v %v", all, err)
	}
	if err = r.DeleteTag(t.Context(), tagID); err != nil {
		t.Fatal(err)
	}
	for _, id := range []int64{one.ID, two.ID} {
		linked, err := r.Tags(t.Context(), id)
		if err != nil || len(linked) != 0 {
			t.Fatal("deleted tag links retained", err)
		}
	}
}

func TestUnchangedTagUpdatePreservesItsTimestamp(t *testing.T) {
	r := testRepository(t)
	tag, err := r.SaveTag(t.Context(), model.Tag{Name: "Review", BackgroundColor: "#123456"})
	if err != nil {
		t.Fatal(err)
	}
	const timestamp = "2020-01-01T00:00:00.000Z"
	if _, err := r.DB.ExecContext(t.Context(), "UPDATE document_tag SET updated_at=? WHERE id=?", timestamp, tag.ID); err != nil {
		t.Fatal(err)
	}
	unchanged, err := r.SaveTag(t.Context(), tag)
	if err != nil || unchanged.UpdatedAt != timestamp {
		t.Fatalf("unchanged tag: %+v %v", unchanged, err)
	}
	tag.Name = "Done"
	changed, err := r.SaveTag(t.Context(), tag)
	if err != nil || changed.UpdatedAt == timestamp {
		t.Fatalf("changed tag: %+v %v", changed, err)
	}
}

func TestTagPatchesPreserveOtherFields(t *testing.T) {
	r := testRepository(t)
	ctx := t.Context()
	tag, err := r.SaveTag(ctx, model.Tag{Name: "Review", BackgroundColor: "#123456"})
	if err != nil {
		t.Fatal(err)
	}
	name, color := "Done", "#abcdef"
	if _, err := r.UpdateTag(ctx, tag.ID, model.TagPatch{Name: &name}); err != nil {
		t.Fatal(err)
	}
	updated, err := r.UpdateTag(ctx, tag.ID, model.TagPatch{BackgroundColor: &color})
	if err != nil || updated.Name != name || updated.BackgroundColor != color {
		t.Fatalf("independent patches did not compose: %+v, %v", updated, err)
	}
}
