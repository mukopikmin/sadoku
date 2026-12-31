package usecase_test

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/http/api"
)

func TestGitHubMonitorKeepsUnchangedHeadsAndRecoversAfterErrors(t *testing.T) {
	f := newGitHubFixture(t)
	updates, unsubscribe := f.s.SubscribeInvalidation()
	defer unsubscribe()
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()
		stopped := make(chan struct{})
		var failures []error
		go func() {
			defer close(stopped)
			f.s.Monitor(ctx, config.Defaults(), func(err error) { failures = append(failures, err) })
		}()
		synctest.Wait()
		time.Sleep(30 * time.Second)
		synctest.Wait()
		select {
		case <-updates:
			t.Fatal("unchanged head invalidated the session")
		default:
		}
		original := f.responses[f.endpoint]
		f.responses[f.endpoint] = "invalid response"
		f.write(t)
		time.Sleep(30 * time.Second)
		synctest.Wait()
		if len(failures) != 1 {
			t.Fatalf("monitor errors: %v", failures)
		}
		f.responses[f.endpoint] = original
		sha := strings.Repeat("b", 40)
		original.(map[string]any)["head"] = map[string]any{"sha": sha}
		f.responses[f.endpoint+"/files?per_page=100&page=1"] = []any{map[string]any{"filename": "added.md", "status": "added"}}
		f.write(t)
		time.Sleep(30 * time.Second)
		synctest.Wait()
		select {
		case <-updates:
		default:
			t.Fatal("new head did not invalidate the session")
		}
		f.s.Mu.Lock()
		if f.s.GitHub.HeadSHA != sha || len(f.s.Documents) != 1 || f.s.Documents[0].RelativePath != "added.md" || !strings.HasSuffix(f.s.Sources[f.s.Documents[0].ID], "?ref="+sha) {
			t.Errorf("refreshed session: %+v %+v", f.s.GitHub, f.s.Documents)
		}
		f.s.Mu.Unlock()
		time.Sleep(30 * time.Second)
		synctest.Wait()
		select {
		case <-updates:
			t.Fatal("unchanged refreshed head invalidated again")
		default:
		}
		cancel()
		<-stopped
	})
	data, err := os.ReadFile(filepath.Join(f.directory, "calls.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	fileRequests, headRequests := 0, 0
	for _, line := range strings.Split(strings.TrimSpace(string(data)), "\n") {
		var call struct{ Endpoint string }
		if err := json.Unmarshal([]byte(line), &call); err != nil {
			t.Fatal(err)
		}
		if strings.Contains(call.Endpoint, "/files?") {
			fileRequests++
		}
		if call.Endpoint == f.endpoint {
			headRequests++
		}
	}
	if fileRequests != 2 {
		t.Fatalf("unchanged head unnecessarily fetched files: %d", fileRequests)
	}
	if headRequests != 5 {
		t.Fatalf("expected initial head and one request per poll, got %d", headRequests)
	}
}

func TestExplicitSessionRefreshUpdatesGitHubHead(t *testing.T) {
	f := newGitHubFixture(t)
	sha := strings.Repeat("b", 40)
	original := f.responses[f.endpoint].(map[string]any)
	original["head"] = map[string]any{"sha": sha}
	f.responses[f.endpoint+"/files?per_page=100&page=1"] = []any{map[string]any{"filename": "added.md", "status": "added"}}
	f.write(t)
	service := &api.Service{Session: f.s}
	if _, err := service.GetSession(t.Context(), connect.NewRequest(&pb.GetSessionRequest{})); err != nil {
		t.Fatal(err)
	}
	if f.s.GitHub.HeadSHA == sha {
		t.Fatal("ordinary GetSession fetched a new head")
	}
	if _, err := service.GetSession(t.Context(), connect.NewRequest(&pb.GetSessionRequest{Refresh: true})); err != nil {
		t.Fatal(err)
	}
	if f.s.GitHub.HeadSHA != sha || len(f.s.Documents) != 1 || f.s.Documents[0].RelativePath != "added.md" {
		t.Fatalf("refreshed session: %+v %+v", f.s.GitHub, f.s.Documents)
	}
}
