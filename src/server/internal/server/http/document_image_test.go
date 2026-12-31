package http_test

import (
	"bytes"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	httpadapter "github.com/mukopikmin/sadoku/internal/server/http"
	"github.com/mukopikmin/sadoku/internal/server/http/api"
	"github.com/mukopikmin/sadoku/internal/server/session"
)

func TestDocumentImage(t *testing.T) {
	root := filepath.Join(t.TempDir(), "project")
	docs := filepath.Join(root, "docs")
	images := filepath.Join(docs, "image")
	if err := os.MkdirAll(images, 0700); err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	if err := png.Encode(&body, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	write := func(t *testing.T, name string, data []byte) {
		t.Helper()
		if err := os.WriteFile(name, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	source := filepath.Join(docs, "document.md")
	write(t, source, []byte("![Screenshot](./image/current%20screen.png)\n"))
	write(t, filepath.Join(images, "current screen.png"), body.Bytes())
	write(t, filepath.Join(root, "shared.png"), body.Bytes())
	outside := filepath.Join(filepath.Dir(root), "outside.png")
	write(t, outside, body.Bytes())
	write(t, filepath.Join(images, "fake.png"), []byte("<html>Not an image</html>"))

	handler, err := httpadapter.New(&api.Service{Session: &session.Session{
		Root: root,
		Sources: map[int64]string{
			1: source,
			2: "https://example.com/document.md",
		},
	}}, httpadapter.Options{})
	if err != nil {
		t.Fatal(err)
	}
	request := func(method, id, reference, byteRange string) *httptest.ResponseRecorder {
		query := url.Values{"path": {reference}}
		req := httptest.NewRequestWithContext(t.Context(), method, "/__sadoku/documents/"+id+"/image?"+query.Encode(), nil)
		if byteRange != "" {
			req.Header.Set("Range", byteRange)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, req)
		return response
	}
	for _, tc := range []struct{ method, reference string }{
		{http.MethodGet, "./image/current%20screen.png"},
		{http.MethodHead, "./image/current%20screen.png"},
		{http.MethodGet, "../shared.png"},
	} {
		response := request(tc.method, "1", tc.reference, "")
		if response.Code != http.StatusOK || response.Header().Get("Content-Type") != "image/png" ||
			response.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s %s: status %d, headers %v", tc.method, tc.reference, response.Code, response.Header())
		}
		if tc.method == http.MethodGet && !bytes.Equal(response.Body.Bytes(), body.Bytes()) {
			t.Errorf("%s did not return the PNG bytes", tc.reference)
		}
		if tc.method == http.MethodHead && response.Body.Len() != 0 {
			t.Error("HEAD returned a response body")
		}
	}
	t.Run("keeps image range responses out of caches", func(t *testing.T) {
		for _, tc := range []struct {
			header string
			status int
		}{
			{"bytes=0-7", http.StatusPartialContent},
			{"bytes=999999-", http.StatusRequestedRangeNotSatisfiable},
		} {
			response := request(http.MethodGet, "1", "./image/current%20screen.png", tc.header)
			if response.Code != tc.status || response.Header().Get("Cache-Control") != "no-store" {
				t.Errorf("range %q: status %d, headers %v", tc.header, response.Code, response.Header())
			}
		}
	})
	t.Run("resolves an escaped colon on filesystems that allow it", func(t *testing.T) {
		if runtime.GOOS == "windows" {
			t.Skip("Windows file names cannot contain colons")
		}
		write(t, filepath.Join(images, "screen:draft.png"), body.Bytes())
		response := request(http.MethodGet, "1", "./image/screen%3Adraft.png", "")
		if response.Code != http.StatusOK || !bytes.Equal(response.Body.Bytes(), body.Bytes()) {
			t.Errorf("did not return the PNG bytes: status %d", response.Code)
		}
	})
	for _, tc := range []struct{ id, reference string }{
		{"1", "./image/missing.png"},
		{"1", "./image/fake.png"},
		{"1", "./image"},
		{"1", "%2e%2e/%2e%2e/outside.png"},
		{"1", "/shared.png"},
		{"2", "./image/current%20screen.png"},
		{"3", "./image/current%20screen.png"},
	} {
		if response := request(http.MethodGet, tc.id, tc.reference, ""); response.Code != http.StatusNotFound {
			t.Errorf("document %s, %s: got %d, want 404", tc.id, tc.reference, response.Code)
		}
	}
	t.Run("rejects symbolic links", func(t *testing.T) {
		if err := os.Symlink(outside, filepath.Join(images, "link.png")); err != nil {
			t.Skipf("symlink unavailable: %v", err)
		}
		if response := request(http.MethodGet, "1", "./image/link.png", ""); response.Code != http.StatusNotFound {
			t.Errorf("got %d, want 404", response.Code)
		}
		if err := os.Symlink(images, filepath.Join(docs, "image-link")); err != nil {
			t.Fatal(err)
		}
		if response := request(http.MethodGet, "1", "./image-link/current%20screen.png", ""); response.Code != http.StatusNotFound {
			t.Errorf("image through a symlinked directory: got %d, want 404", response.Code)
		}
	})
}
