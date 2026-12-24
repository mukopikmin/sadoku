package http_test

import (
	"os"
	"path/filepath"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/repository"
)

func TestDocumentFilterLifecycle(t *testing.T) {
	_, server, _ := setup(t)
	ctx := t.Context()
	client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL, connect.WithProtoJSON())
	documents, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{}))
	if err != nil || len(documents.Msg.Documents) != 1 {
		t.Fatalf("list documents: %v, %v", documents, err)
	}
	tags, err := client.ReplaceDocumentTags(ctx, connect.NewRequest(&pb.ReplaceDocumentTagsRequest{
		DocumentId: documents.Msg.Documents[0].Id,
		Tags: []*pb.TagReference{
			{Reference: &pb.TagReference_Name{Name: "Review"}},
			{Reference: &pb.TagReference_Name{Name: "Guide"}},
		},
	}))
	if err != nil || len(tags.Msg.Tags) != 2 {
		t.Fatalf("create tags: %v, %v", tags, err)
	}
	tagIDs := make(map[string]uint64, len(tags.Msg.Tags))
	for _, tag := range tags.Msg.Tags {
		tagIDs[tag.Name] = tag.Id
	}
	review, guide := tagIDs["Review"], tagIDs["Guide"]
	save := func(request *pb.SaveDocumentFilterRequest, want connect.Code) uint64 {
		t.Helper()
		response, err := client.SaveDocumentFilter(ctx, connect.NewRequest(request))
		if want != 0 {
			if connect.CodeOf(err) != want {
				t.Fatalf("save %v: got %v, want %v", request, err, want)
			}
			return 0
		}
		if err != nil || response.Msg.Id == 0 {
			t.Fatalf("save %v: %v, %v", request, response, err)
		}
		return response.Msg.Id
	}
	list := func() []*pb.DocumentFilter {
		t.Helper()
		response, err := client.ListDocumentFilters(ctx, connect.NewRequest(&pb.ListDocumentFiltersRequest{}))
		if err != nil {
			t.Fatal(err)
		}
		if response.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("missing cache policy")
		}
		return response.Msg.Filters
	}
	save(&pb.SaveDocumentFilterRequest{Name: "Empty", Query: "  "}, connect.CodeInvalidArgument)
	save(&pb.SaveDocumentFilterRequest{Name: "Duplicate tags", TagIds: []uint64{review, review}}, connect.CodeInvalidArgument)
	save(&pb.SaveDocumentFilterRequest{Name: "Missing tag", TagIds: []uint64{guide, 999}}, connect.CodeInvalidArgument)
	if len(list()) != 0 {
		t.Fatal("invalid creations were persisted")
	}
	id := save(&pb.SaveDocumentFilterRequest{Name: "  To review  ", Query: " docs/ ", TagIds: []uint64{review, guide}}, 0)
	save(&pb.SaveDocumentFilterRequest{Name: "to review", Query: "elsewhere"}, connect.CodeAlreadyExists)
	save(&pb.SaveDocumentFilterRequest{Id: &id, Name: "Failed update", TagIds: []uint64{999}}, connect.CodeInvalidArgument)
	filters := list()
	if len(filters) != 1 || filters[0].Name != "To review" || filters[0].Query != "docs/" || len(filters[0].Tags) != 2 {
		t.Fatalf("original filter after rejected mutations: %v", filters)
	}

	path := filepath.Join(os.Getenv("SADOKU_COMMENTS_DIR"), "sadoku.sqlite3")
	reopened, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = reopened.Close() })
	repo := &repository.Repository{DB: reopened, Path: path}
	persisted, err := repo.DocumentFilters(ctx)
	if err != nil || len(persisted) != 1 || persisted[0].Name != "To review" || persisted[0].Query != "docs/" || len(persisted[0].Tags) != 2 {
		t.Fatalf("reopen: %v, %v", persisted, err)
	}
	if _, err := client.DeleteTag(ctx, connect.NewRequest(&pb.DeleteTagRequest{Id: guide})); err != nil {
		t.Fatal(err)
	}
	if filters := list(); len(filters) != 1 || len(filters[0].Tags) != 1 || filters[0].Tags[0].Id != review {
		t.Fatalf("filter after deleting one of its tags: %v", filters)
	}
	if updated := save(&pb.SaveDocumentFilterRequest{Id: &id, Name: "Updated", TagIds: []uint64{review}}, 0); updated != id {
		t.Fatalf("update changed filter ID from %d to %d", id, updated)
	}
	if _, err := client.UpdateTag(ctx, connect.NewRequest(&pb.UpdateTagRequest{Id: review, Name: "Renamed", BackgroundColor: "#abcdef"})); err != nil {
		t.Fatal(err)
	}
	filters = list()
	if len(filters) != 1 || filters[0].Name != "Updated" || filters[0].Query != "" || len(filters[0].Tags) != 1 || filters[0].Tags[0].Name != "Renamed" {
		t.Fatalf("filter after update and tag rename: %v", filters)
	}
	if _, err := client.DeleteTag(ctx, connect.NewRequest(&pb.DeleteTagRequest{Id: review})); err != nil {
		t.Fatal(err)
	}
	if filters := list(); len(filters) != 1 || len(filters[0].Tags) != 0 {
		t.Fatalf("filter after tag deletion: %v", filters)
	}
	if _, err := client.DeleteDocumentFilter(ctx, connect.NewRequest(&pb.DeleteDocumentFilterRequest{Id: id})); err != nil {
		t.Fatal(err)
	}
	save(&pb.SaveDocumentFilterRequest{Id: &id, Name: "Removed", Query: "docs"}, connect.CodeNotFound)
	if len(list()) != 0 {
		t.Fatal("deleted filter was recreated")
	}
}
