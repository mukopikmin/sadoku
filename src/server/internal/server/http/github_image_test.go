package http_test

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	httpadapter "github.com/mukopikmin/sadoku/internal/server/http"
	"github.com/mukopikmin/sadoku/internal/server/http/api"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func TestGitHubMarkdownImages(t *testing.T) {
	directory := t.TempDir()
	installHTTPGitHubFixture(t, directory)
	ref := strings.Repeat("a", 40)
	svg := `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>`
	avifHeader := "\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00mif1avif"
	var pngBody bytes.Buffer
	if err := png.Encode(&pngBody, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	responses, err := json.Marshal(map[string][]byte{
		"repos/owner/repo/contents/guides/images/flow%20%231.svg?ref=" + ref: []byte(svg),
		"repos/owner/repo/contents/images/banner.svg?ref=" + ref:             []byte(svg),
		"repos/owner/repo/contents/images/invalid.svg?ref=" + ref:            []byte("<html><script>throw 'unexpected HTML'</script></html>"),
		"repos/owner/repo/contents/images/banner.avif?ref=" + ref:            []byte(avifHeader),
		"repos/owner/repo/contents/images/truncated.avif?ref=" + ref:         []byte(avifHeader[:20]),
		"repos/owner/repo/contents/images/banner.png?ref=" + ref:             pngBody.Bytes(),
	})
	if err != nil {
		t.Fatal(err)
	}
	fixture := filepath.Join(directory, "github.json")
	if err = os.WriteFile(fixture, responses, 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("SADOKU_HTTP_GH_RESPONSES", fixture)
	t.Setenv("SADOKU_HTTP_GH_RAW_IMAGES", "1")
	s := &usecase.Session{
		GitHub:    &usecase.Pull{Owner: "owner", Repo: "repo", HeadSHA: ref},
		Documents: []model.Document{{ID: 1, RelativePath: "guides/setup/local.md"}},
	}
	handler, err := httpadapter.New(&api.Service{Session: s}, httpadapter.Options{})
	if err != nil {
		t.Fatal(err)
	}
	const endpoint = "/__sadoku/documents/1/github-image"
	requestImage := func(t *testing.T, ref, source, site string) *httptest.ResponseRecorder {
		t.Helper()
		query := url.Values{"ref": {ref}, "src": {source}}
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, endpoint+"?"+query.Encode(), nil)
		if site != "" {
			req.Header.Set("Sec-Fetch-Site", site)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, req)
		return response
	}
	for _, test := range []struct {
		name, source, ref string
		status            int
	}{
		{"relative to nested Markdown", "../images/flow%20%231.svg?v=1", ref, http.StatusOK},
		{"relative to repository root", "/images/banner.svg", ref, http.StatusOK},
		{"not an image", "/images/invalid.svg", ref, http.StatusUnsupportedMediaType},
		{"truncated AVIF header", "/images/truncated.avif", ref, http.StatusUnsupportedMediaType},
		{"missing image", "missing.svg", ref, http.StatusNotFound},
		{"stale revision", "/images/banner.svg", strings.Repeat("b", 40), http.StatusNotFound},
		{"absolute URL", "https://example.com/banner.svg", ref, http.StatusBadRequest},
		{"outside repository", "%2e%2e/%2e%2e/%2e%2e/banner.svg", ref, http.StatusBadRequest},
	} {
		t.Run(test.name, func(t *testing.T) {
			response := requestImage(t, test.ref, test.source, "")
			if response.Code != test.status {
				t.Fatalf("image status = %d, want %d: %s", response.Code, test.status, response.Body)
			}
			if test.status == http.StatusOK {
				headers := response.Header()
				if response.Body.String() != svg || headers.Get("Content-Type") != "image/svg+xml" {
					t.Fatalf("unexpected image response: %v %q", headers, response.Body)
				}
				if headers.Get("Cache-Control") != "no-store" || !strings.Contains(headers.Get("Content-Security-Policy"), "sandbox") {
					t.Fatalf("missing image response restrictions: %v", headers)
				}
			}
		})
	}
	for _, test := range []struct {
		name, source, contentType string
		body                      []byte
	}{
		{"AVIF compatible brand", "/images/banner.avif", "image/avif", []byte(avifHeader)},
		{"PNG binary bytes", "/images/banner.png", "image/png", pngBody.Bytes()},
	} {
		t.Run(test.name, func(t *testing.T) {
			response := requestImage(t, ref, test.source, "same-origin")
			if response.Code != http.StatusOK || response.Header().Get("Content-Type") != test.contentType ||
				!bytes.Equal(response.Body.Bytes(), test.body) {
				t.Fatalf("unexpected image response: %d %v %q", response.Code, response.Header(), response.Body)
			}
		})
	}
	t.Run("rejects cross-origin browser requests", func(t *testing.T) {
		for _, site := range []string{"cross-site", "same-site"} {
			response := requestImage(t, ref, "/images/banner.svg", site)
			if response.Code != http.StatusForbidden {
				t.Errorf("Sec-Fetch-Site %q: got %d, want %d", site, response.Code, http.StatusForbidden)
			}
		}
	})
}
