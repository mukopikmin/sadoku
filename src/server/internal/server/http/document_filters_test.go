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
	save := func(request *pb.SaveDocumentFilterRequest, want connect.Code) {
		t.Helper()
		_, err := client.SaveDocumentFilter(ctx, connect.NewRequest(request))
		if want == 0 && err == nil {
			return
		}
		if want == 0 || connect.CodeOf(err) != want {
			t.Fatalf("save %v: got %v, want %v", request, err, want)
		}
	}
	get := func() *pb.DocumentFilter {
		t.Helper()
		response, err := client.GetDocumentFilter(ctx, connect.NewRequest(&pb.GetDocumentFilterRequest{}))
		if err != nil {
			t.Fatal(err)
		}
		if response.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("missing cache policy")
		}
		return response.Msg.Filter
	}
	save(&pb.SaveDocumentFilterRequest{Query: "  "}, connect.CodeInvalidArgument)
	save(&pb.SaveDocumentFilterRequest{TagIds: []uint64{review, review}}, connect.CodeInvalidArgument)
	save(&pb.SaveDocumentFilterRequest{TagIds: []uint64{guide, 999}}, connect.CodeInvalidArgument)
	if get() != nil {
		t.Fatal("invalid criteria were persisted")
	}
	save(&pb.SaveDocumentFilterRequest{Query: " docs/ ", TagIds: []uint64{review, guide}}, 0)
	save(&pb.SaveDocumentFilterRequest{Query: " elsewhere ", TagIds: []uint64{999}}, connect.CodeInvalidArgument)
	if filter := get(); filter == nil || filter.Query != "docs/" || len(filter.Tags) != 2 {
		t.Fatalf("original filter after rejected replacement: %v", filter)
	}

	path := filepath.Join(os.Getenv("SADOKU_COMMENTS_DIR"), "sadoku.sqlite3")
	reopened, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = reopened.Close() })
	repo := &repository.Repository{DB: reopened, Path: path}
	persisted, err := repo.DocumentFilter(ctx)
	if err != nil || persisted == nil || persisted.Query != "docs/" || len(persisted.Tags) != 2 {
		t.Fatalf("reopen: %v, %v", persisted, err)
	}
	if _, err := client.DeleteTag(ctx, connect.NewRequest(&pb.DeleteTagRequest{Id: guide})); err != nil {
		t.Fatal(err)
	}
	if filter := get(); filter == nil || len(filter.Tags) != 1 || filter.Tags[0].Id != review {
		t.Fatalf("filter after deleting one of its tags: %v", filter)
	}

	save(&pb.SaveDocumentFilterRequest{Query: "guide"}, 0)
	if filter := get(); filter == nil || filter.Query != "guide" || len(filter.Tags) != 0 {
		t.Fatalf("replacement kept old criteria: %v", filter)
	}
	save(&pb.SaveDocumentFilterRequest{TagIds: []uint64{review}}, 0)
	var count int
	if err := reopened.QueryRowContext(ctx, "SELECT COUNT(*) FROM document_filter").Scan(&count); err != nil || count != 1 {
		t.Fatalf("repeated saves left %d stored filters: %v", count, err)
	}
	if _, err := client.UpdateTag(ctx, connect.NewRequest(&pb.UpdateTagRequest{Id: review, Name: "Renamed", BackgroundColor: "#abcdef"})); err != nil {
		t.Fatal(err)
	}
	if filter := get(); filter == nil || filter.Query != "" || len(filter.Tags) != 1 || filter.Tags[0].Name != "Renamed" {
		t.Fatalf("filter after replacement and tag rename: %v", filter)
	}
	if _, err := client.DeleteTag(ctx, connect.NewRequest(&pb.DeleteTagRequest{Id: review})); err != nil {
		t.Fatal(err)
	}
	if filter := get(); filter == nil || len(filter.Tags) != 0 {
		t.Fatalf("filter after tag deletion: %v", filter)
	}
	for range 2 {
		if _, err := client.DeleteDocumentFilter(ctx, connect.NewRequest(&pb.DeleteDocumentFilterRequest{})); err != nil {
			t.Fatal(err)
		}
	}
	if get() != nil {
		t.Fatal("deleted filter is still available")
	}
}
