package http_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/db"
	httpadapter "github.com/mukopikmin/sadoku/internal/server/http"
	"github.com/mukopikmin/sadoku/internal/server/http/api"
	"github.com/mukopikmin/sadoku/internal/server/query"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func testRepositories(repo *repository.Repository) usecase.SessionRepositories {
	return usecase.SessionRepositories{
		Documents:            repo,
		Revisions:            repo,
		Comments:             repo,
		CommentNotifications: repo,
		TableLayouts:         repo,
		Tags:                 repo,
	}
}

func testService(s *usecase.Session, repo *repository.Repository) *api.Service {
	return &api.Service{
		Session:            s,
		Tags:               usecase.NewTags(repo),
		Instructions:       usecase.NewDocumentInstructions(repo),
		Memories:           usecase.NewMemories(repo),
		GlobalInstructions: usecase.NewGlobalInstructions(repo),
		DocumentFilters:    usecase.NewDocumentFilters(repo),
		Queries:            query.New(repo.DB),
	}
}

func setup(t *testing.T) (*usecase.Session, *httptest.Server, string) {
	t.Helper()
	directory := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(directory, "config"))
	t.Setenv("APPDATA", "")
	t.Setenv("SADOKU_COMMENTS_DIR", filepath.Join(directory, "comments"))
	docs := filepath.Join(directory, "docs")
	if err := os.Mkdir(docs, 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(docs, "readme.md")
	if err := os.WriteFile(file, []byte("# Title\n\nBody\n"), 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(directory, "comments", "sadoku.sqlite3")
	database, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	repo := &repository.Repository{DB: database, Path: path}
	s, err := usecase.NewSession(context.Background(), docs, testRepositories(repo), config.Defaults())
	if err != nil {
		t.Fatal(err)
	}
	s.Prepare(context.Background(), config.Defaults())
	handler, err := httpadapter.New(testService(s, repo), httpadapter.Options{TrustForwardedPrefix: true})
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return s, server, file
}

func TestReloadDocuments(t *testing.T) {
	_, server, original := setup(t)
	client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL, connect.WithProtoJSON())
	list := func() []*pb.DocumentSummary {
		t.Helper()
		response, err := client.ListDocuments(t.Context(), connect.NewRequest(&pb.ListDocumentsRequest{}))
		if err != nil {
			t.Fatal(err)
		}
		return response.Msg.Documents
	}
	reload := func() error {
		_, err := client.ReloadDocuments(t.Context(), connect.NewRequest(&pb.ReloadDocumentsRequest{}))
		return err
	}
	documents := list()
	if len(documents) != 1 {
		t.Fatalf("initial documents: %v", documents)
	}
	originalID := documents[0].Id
	_, err := client.UpdateDocumentTitle(t.Context(), connect.NewRequest(&pb.UpdateDocumentTitleRequest{
		DocumentId: originalID, Title: "Saved title",
	}))
	if err != nil {
		t.Fatal(err)
	}
	root := filepath.Dir(original)
	added := filepath.Join(root, "added.md")
	if err := os.WriteFile(added, []byte("# Added\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(original); err != nil {
		t.Fatal(err)
	}
	if documents = list(); len(documents) != 1 || documents[0].Deleted {
		t.Fatalf("documents before reload: %v", documents)
	}
	if err := reload(); err != nil {
		t.Fatal(err)
	}
	documents = list()
	if len(documents) != 2 || documents[0].RelativePath != "added.md" || documents[0].Deleted ||
		documents[1].Id != originalID || !documents[1].Deleted || documents[1].GetDisplayTitle() != "Saved title" {
		t.Fatalf("documents after reload: %v", documents)
	}
	addedID := documents[0].Id

	if err := os.Rename(root, root+"-moved"); err != nil {
		t.Fatal(err)
	}
	if err := reload(); connect.CodeOf(err) != connect.CodeInternal {
		t.Fatalf("reload with missing directory: %v", err)
	}
	if documents = list(); len(documents) != 2 || documents[0].Id != addedID || !documents[1].Deleted {
		t.Fatalf("documents after failed reload: %v", documents)
	}
	if err := os.Rename(root+"-moved", root); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(added, original); err != nil {
		t.Fatal(err)
	}
	binaryClient := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL)
	if _, err := binaryClient.ReloadDocuments(t.Context(), connect.NewRequest(&pb.ReloadDocumentsRequest{})); err != nil {
		t.Fatal(err)
	}
	documents = list()
	if len(documents) != 2 || documents[0].Id != addedID || !documents[0].Deleted ||
		documents[1].Id != originalID || documents[1].Deleted || documents[1].GetDisplayTitle() != "Saved title" {
		t.Fatalf("documents after recovery: %v", documents)
	}
	for _, document := range documents {
		response, err := client.GetDocument(t.Context(), connect.NewRequest(&pb.GetDocumentRequest{DocumentId: document.Id}))
		if err != nil {
			t.Fatal(err)
		}
		if response.Msg.Deleted != document.Deleted || response.Msg.Markdown != "# Added\n" {
			t.Fatalf("document %d after recovery: %v", document.Id, response.Msg)
		}
	}
}

func TestConnectWorkflow(t *testing.T) {
	for _, jsonCodec := range []bool{true, false} {
		t.Run(map[bool]string{true: "JSON", false: "Protobuf"}[jsonCodec], func(t *testing.T) {
			_, server, file := setup(t)
			options := []connect.ClientOption{}
			if jsonCodec {
				options = append(options, connect.WithProtoJSON())
			}
			client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL, options...)
			ctx := context.Background()
			info, err := client.GetSession(ctx, connect.NewRequest(&pb.GetSessionRequest{}))
			if err != nil || !info.Msg.CanCreateDocuments {
				t.Fatalf("session: %v %v", info, err)
			}
			list, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{}))
			if err != nil || len(list.Msg.Documents) != 1 {
				t.Fatalf("list %v %v", list, err)
			}
			id := list.Msg.Documents[0].Id
			_, err = client.UpdateTag(ctx, connect.NewRequest(&pb.UpdateTagRequest{Name: "invalid", BackgroundColor: "#abcdef"}))
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("zero-ID update created a tag: %v", err)
			}
			_, err = client.UpdateInstruction(ctx, connect.NewRequest(&pb.UpdateInstructionRequest{DocumentId: id, Content: "invalid"}))
			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Fatalf("zero-ID update created an instruction: %v", err)
			}
			preview, err := client.GetDocument(ctx, connect.NewRequest(&pb.GetDocumentRequest{DocumentId: id, IncludeRevisionId: true}))
			if err != nil || preview.Msg.GetRevisionId() == 0 {
				t.Fatalf("preview revision %v %v", preview, err)
			}
			create := &pb.CreateCommentRequest{DocumentId: id, StartLine: 3, EndLine: 3, Body: "Review", ExpectedRevisionId: preview.Msg.RevisionId}
			created, err := client.CreateComment(ctx, connect.NewRequest(create))
			if err != nil || created.Msg.Body != "Review" {
				t.Fatalf("create %v %v", created, err)
			}
			if created.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("missing cache policy")
			}
			commentID := created.Msg.Id
			reply, err := client.CreateReply(ctx, connect.NewRequest(&pb.CreateReplyRequest{DocumentId: id, CommentId: commentID, Body: "Reply"}))
			if err != nil || len(reply.Msg.Replies) != 1 {
				t.Fatalf("reply %v %v", reply, err)
			}
			resolved, err := client.SetCommentResolution(ctx, connect.NewRequest(&pb.SetCommentResolutionRequest{DocumentId: id, CommentId: commentID, Resolved: true}))
			if err != nil || !resolved.Msg.Resolved || resolved.Msg.ResolvedBy.Type != "human" {
				t.Fatalf("resolve %v %v", resolved, err)
			}
			if err = os.WriteFile(file, []byte("# Title\n\nAdded\nBody edited\n"), 0600); err != nil {
				t.Fatal(err)
			}
			_, err = client.CreateComment(ctx, connect.NewRequest(create))
			if connect.CodeOf(err) != connect.CodeAborted {
				t.Fatalf("posting from the old revision: %v", err)
			}
			comments, err := client.ListComments(ctx, connect.NewRequest(&pb.ListCommentsRequest{DocumentId: id}))
			if err != nil || len(comments.Msg.Comments) != 1 || comments.Msg.Comments[0].Stale {
				t.Fatalf("comments %v %v", comments, err)
			}
			revisions, err := client.ListDocumentRevisions(ctx, connect.NewRequest(&pb.ListDocumentRevisionsRequest{DocumentId: id}))
			if err != nil || len(revisions.Msg.Revisions) != 2 {
				t.Fatalf("revisions %v %v", revisions, err)
			}
			oldID := revisions.Msg.Revisions[1].Id
			old, err := client.GetDocumentRevision(ctx, connect.NewRequest(&pb.GetDocumentRevisionRequest{DocumentId: id, RevisionId: oldID}))
			if err != nil || old.Msg.Markdown != "# Title\n\nBody\n" {
				t.Fatalf("revision %v %v", old, err)
			}
			wrong := "wrong"
			_, err = client.RestoreDocumentRevision(ctx, connect.NewRequest(&pb.RestoreDocumentRevisionRequest{DocumentId: id, RevisionId: oldID, ExpectedMarkdown: &wrong}))
			if connect.CodeOf(err) != connect.CodeAborted {
				t.Fatalf("restore conflict %v", err)
			}
			current := "# Title\n\nAdded\nBody edited\n"
			_, err = client.RestoreDocumentRevision(ctx, connect.NewRequest(&pb.RestoreDocumentRevisionRequest{DocumentId: id, RevisionId: oldID, ExpectedMarkdown: &current}))
			if err != nil {
				t.Fatal(err)
			}
			b, _ := os.ReadFile(file)
			if string(b) != old.Msg.Markdown {
				t.Fatal("restore failed")
			}
			tags, err := client.ReplaceDocumentTags(ctx, connect.NewRequest(&pb.ReplaceDocumentTagsRequest{DocumentId: id, Tags: []*pb.TagReference{{Reference: &pb.TagReference_Name{Name: "Review"}}}}))
			if err != nil || len(tags.Msg.Tags) != 1 {
				t.Fatalf("tags %v %v", tags, err)
			}
			duplicateTag := &pb.TagReference{Reference: &pb.TagReference_Id{Id: tags.Msg.Tags[0].Id}}
			_, err = client.ReplaceDocumentTags(ctx, connect.NewRequest(&pb.ReplaceDocumentTagsRequest{
				DocumentId: id, Tags: slices.Repeat([]*pb.TagReference{duplicateTag}, 21),
			}))
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("accepted 21 tag references: %v", err)
			}
			_, err = client.UpdateTag(ctx, connect.NewRequest(&pb.UpdateTagRequest{Id: tags.Msg.Tags[0].Id, Name: "Done", BackgroundColor: "#abcdef"}))
			if err != nil {
				t.Fatal(err)
			}
			note, err := client.CreateInstruction(ctx, connect.NewRequest(&pb.CreateInstructionRequest{DocumentId: id, Content: "Check wording"}))
			if err != nil || note.Msg.Content != "Check wording" {
				t.Fatalf("instruction %v %v", note, err)
			}
			_, err = client.UpdateInstruction(ctx, connect.NewRequest(&pb.UpdateInstructionRequest{DocumentId: id, InstructionId: note.Msg.Id, Content: "Updated"}))
			if err != nil {
				t.Fatal(err)
			}
			_, err = client.DeleteInstruction(ctx, connect.NewRequest(&pb.DeleteInstructionRequest{DocumentId: id, InstructionId: note.Msg.Id}))
			if err != nil {
				t.Fatal(err)
			}
			_, err = client.UpdateSettings(ctx, connect.NewRequest(&pb.UpdateSettingsRequest{Theme: "dark", CodeWrap: "wrap", FontScale: 1.1, MaxDepth: 3, MaxFiles: 30, ExcludedDirectories: []string{".git"}, MarkdownExtensions: []string{".md"}}))
			if err != nil {
				t.Fatal(err)
			}
			settings, err := client.GetSettings(ctx, connect.NewRequest(&pb.GetSettingsRequest{}))
			if err != nil || settings.Msg.GetTheme() != "dark" || settings.Msg.FontScale != 1.1 {
				t.Fatalf("settings %v %v", settings, err)
			}
			newDoc, err := client.CreateDocument(ctx, connect.NewRequest(&pb.CreateDocumentRequest{Filename: "new", Title: "Custom\r\n"}))
			if err != nil || newDoc.Msg.RelativePath != "new.md" || newDoc.Msg.GetDisplayTitle() != "Custom" {
				t.Fatalf("new doc %v %v", newDoc, err)
			}
			_, err = client.UpdateDocumentTitle(ctx, connect.NewRequest(&pb.UpdateDocumentTitleRequest{
				DocumentId: newDoc.Msg.Id, Title: "Changed\r\n",
			}))
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("title update accepted a trailing newline: %v", err)
			}
			_, err = client.GetDocument(ctx, connect.NewRequest(&pb.GetDocumentRequest{DocumentId: ^uint64(0)}))
			if connect.CodeOf(err) != connect.CodeInvalidArgument && connect.CodeOf(err) != connect.CodeNotFound {
				t.Fatalf("overflow %v", err)
			}
			_, err = client.DeleteReply(ctx, connect.NewRequest(&pb.DeleteReplyRequest{DocumentId: id, CommentId: commentID, ReplyId: reply.Msg.Replies[0].Id}))
			if err != nil {
				t.Fatal(err)
			}
			_, err = client.DeleteComment(ctx, connect.NewRequest(&pb.DeleteCommentRequest{DocumentId: id, CommentId: commentID}))
			if err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestDocumentCommentProgress(t *testing.T) {
	_, server, file := setup(t)
	ctx := t.Context()
	client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL)
	empty, err := client.CreateDocument(ctx, connect.NewRequest(&pb.CreateDocumentRequest{Filename: "empty"}))
	if err != nil {
		t.Fatal(err)
	}
	initial, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{}))
	if err != nil {
		t.Fatal(err)
	}
	var documentID uint64
	for _, doc := range initial.Msg.Documents {
		if doc.CommentProgress != nil {
			t.Fatal("progress was included without being requested")
		}
		if doc.RelativePath == "readme.md" {
			documentID = doc.Id
		}
	}
	assertCounts := func(total, resolved uint64) {
		t.Helper()
		list, err := client.ListDocuments(ctx, connect.NewRequest(&pb.ListDocumentsRequest{IncludeCommentProgress: true}))
		if err != nil {
			t.Fatal(err)
		}
		if len(list.Msg.Documents) != 2 {
			t.Fatalf("expected two documents, got %v", list.Msg.Documents)
		}
		for _, doc := range list.Msg.Documents {
			wantTotal, wantResolved := total, resolved
			if doc.Id == empty.Msg.Id {
				wantTotal, wantResolved = 0, 0
			}
			if got := doc.CommentProgress; got == nil || got.Total != wantTotal || got.Resolved != wantResolved {
				t.Errorf("%s progress = %v, want %d/%d resolved", doc.RelativePath, got, wantResolved, wantTotal)
			}
		}
	}
	assertCounts(0, 0)
	thread, err := client.CreateComment(ctx, connect.NewRequest(&pb.CreateCommentRequest{DocumentId: documentID, StartLine: 3, EndLine: 3, Body: "Review"}))
	if err != nil {
		t.Fatal(err)
	}
	id := thread.Msg.Id
	assertCounts(1, 0)
	if _, err = client.CreateReply(ctx, connect.NewRequest(&pb.CreateReplyRequest{DocumentId: documentID, CommentId: id, Body: "Reply"})); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(file, []byte("# New text\n"), 0600); err != nil {
		t.Fatal(err)
	}
	comments, err := client.ListComments(ctx, connect.NewRequest(&pb.ListCommentsRequest{DocumentId: documentID}))
	if err != nil || len(comments.Msg.Comments) != 1 || !comments.Msg.Comments[0].Stale {
		t.Fatalf("expected one stale thread, got %v, err %v", comments, err)
	}
	assertCounts(1, 0)
	if _, err = client.SetCommentResolution(ctx, connect.NewRequest(&pb.SetCommentResolutionRequest{DocumentId: documentID, CommentId: id, Resolved: true})); err != nil {
		t.Fatal(err)
	}
	assertCounts(1, 1)
	if _, err = client.SetCommentResolution(ctx, connect.NewRequest(&pb.SetCommentResolutionRequest{DocumentId: documentID, CommentId: id})); err != nil {
		t.Fatal(err)
	}
	assertCounts(1, 0)
	if _, err = client.DeleteComment(ctx, connect.NewRequest(&pb.DeleteCommentRequest{DocumentId: documentID, CommentId: id})); err != nil {
		t.Fatal(err)
	}
	assertCounts(0, 0)
}

func TestHTTPAssetsAndValidation(t *testing.T) {
	_, server, _ := setup(t)
	request := func(method, path, body string) *http.Response {
		t.Helper()
		req, _ := http.NewRequestWithContext(t.Context(), method, server.URL+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Connect-Protocol-Version", "1")
		res, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	spaResponse := request("GET", "/documents/1", "")
	defer func() { _ = spaResponse.Body.Close() }()
	b, _ := io.ReadAll(spaResponse.Body)
	if spaResponse.StatusCode != 200 || !bytes.Contains(b, []byte("sadoku-client-root")) {
		t.Fatal("SPA unavailable")
	}
	manifestResponse := request("GET", "/assets/.vite/manifest.json", "")
	defer func() { _ = manifestResponse.Body.Close() }()
	var manifest map[string]struct{ File string }
	if err := json.NewDecoder(manifestResponse.Body).Decode(&manifest); err != nil {
		t.Fatal(err)
	}
	assetResponse := request("GET", "/assets/"+manifest["main.tsx"].File, "")
	defer func() { _ = assetResponse.Body.Close() }()
	if assetResponse.StatusCode != 200 || !strings.Contains(assetResponse.Header.Get("Cache-Control"), "immutable") {
		t.Fatal("fingerprinted asset unavailable")
	}
	traversalResponse := request("GET", "/assets/%2e%2e%2fgo.mod", "")
	defer func() { _ = traversalResponse.Body.Close() }()
	if traversalResponse.StatusCode != 404 {
		t.Fatalf("traversal %d", traversalResponse.StatusCode)
	}
	req, _ := http.NewRequestWithContext(t.Context(), "GET", server.URL+"/", nil)
	req.Header.Set("X-Forwarded-Prefix", "/x\"bad")
	res, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != 400 {
		t.Fatal("unsafe prefix accepted")
	}
	invalidCommentResponse := request("POST", "/sadoku.preview.v1.PreviewService/CreateComment", `{"documentId":"1","startLine":0,"endLine":0,"body":"bad"}`)
	defer func() { _ = invalidCommentResponse.Body.Close() }()
	if invalidCommentResponse.StatusCode != 400 {
		t.Fatalf("invalid range %d", invalidCommentResponse.StatusCode)
	}
}

func TestNoSyncDisablesEvents(t *testing.T) {
	s, _, _ := setup(t)
	handler, err := httpadapter.New(&api.Service{Session: s}, httpadapter.Options{NoSync: true, OnStreamOpen: func() { t.Fatal("opened stream") }})
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/__sadoku/events", "/__sadoku/documents/1/events"} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequestWithContext(t.Context(), "GET", path, nil))
		if response.Code != 404 {
			t.Fatalf("%s: %d", path, response.Code)
		}
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequestWithContext(t.Context(), "GET", "/", nil))
	if !strings.Contains(response.Body.String(), `data-sync-enabled="false"`) {
		t.Fatal("missing no-sync bootstrap")
	}
}

func TestRoutingFallbacksPreserveHTTPResponses(t *testing.T) {
	_, server, _ := setup(t)
	for _, tc := range []struct {
		method, path string
		status       int
		body         string
	}{
		{"GET", "/__sadoku/unknown", 404, "Not found."},
		{"GET", "/__sadoku/events/unknown", 404, "Not found."},
		{"POST", "/__sadoku/settings", 405, "Method not allowed."},
		{"HEAD", "/__sadoku/documents", 405, ""},
		{"POST", "/__sadoku/events", 405, "Method not allowed."},
		{"GET", "/__sadoku/documents/1/unknown", 405, "Method not allowed."},
		{"POST", "/__sadoku/documents/01/unknown", 404, "Document not found."},
		{"GET", "/__sadoku/global-instructions/invalid", 404, "Instruction not found."},
		{"POST", "/documents/1", 405, "Method not allowed."},
		{"GET", "/assets-missing", 404, "Asset not found."},
		{"POST", "/assets/missing.js", 405, "Method not allowed."},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			body := restRequest(t.Context(), t, server.URL, tc.method, tc.path, "", "", tc.status)
			if string(body) != tc.body {
				t.Fatalf("body = %q, want %q", body, tc.body)
			}
		})
	}
}

func TestRESTDecodedParametersAndBodyCannotOverrideRouteIDs(t *testing.T) {
	_, server, _ := setup(t)
	body := restRequest(t.Context(), t, server.URL, "GET", "/__sadoku/documents/%31", "", "", 200)
	var document struct{ ID int64 }
	if err := json.Unmarshal(body, &document); err != nil || document.ID != 1 {
		t.Fatalf("decoded document route: %s (%v)", body, err)
	}
	body = restRequest(t.Context(), t, server.URL, "POST", "/__sadoku/documents/1/instructions",
		`{"content":"Original","documentId":999,"instructionId":999}`, "application/json", 201)
	var instruction struct{ ID int64 }
	if err := json.Unmarshal(body, &instruction); err != nil || instruction.ID != 1 {
		t.Fatalf("create instruction: %s (%v)", body, err)
	}
	body = restRequest(t.Context(), t, server.URL, "PUT", "/__sadoku/documents/%31/instructions/%30x1",
		`{"content":"Updated","documentId":999,"instructionId":999}`, "application/json", 200)
	var updated struct {
		ID, DocumentID int64
		Content        string
	}
	if err := json.Unmarshal(body, &updated); err != nil || updated.ID != 1 || updated.DocumentID != 1 || updated.Content != "Updated" {
		t.Fatalf("update instruction: %s (%v)", body, err)
	}
}
