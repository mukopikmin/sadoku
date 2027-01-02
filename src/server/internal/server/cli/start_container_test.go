package cli

import (
	"context"
	"io"
	"path/filepath"
	"strings"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/config"
)

func TestStartContainer(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	root := t.TempDir()
	t.Setenv(previewRootEnv, root)
	args := []string{"start", "--host", "0.0.0.0", "--no-open", "--no-sync"}
	for _, tc := range []struct {
		name, source, port, trust string
		flags                     []string
		want                      StartOptions
	}{
		{
			name: "bundled preview",
			want: StartOptions{
				Source: filepath.Join(root, "documents"), CommentsDirectory: filepath.Join(root, "comments"),
				Host: "0.0.0.0", Port: 8080, NoSync: true,
			},
		},
		{
			name: "custom source and Cloud Run port", source: "/app/docs/my guide.md", port: "9000", trust: "true",
			want: StartOptions{Source: "/app/docs/my guide.md", Host: "0.0.0.0", Port: 9000, NoSync: true, TrustForwardedPrefix: true},
		},
		{
			name: "explicit port and forwarded-prefix flags", source: "/app/README.md", port: "9000", trust: "true",
			flags: []string{"--port", "9090", "--trust-forwarded-prefix=false"},
			want:  StartOptions{Source: "/app/README.md", Host: "0.0.0.0", Port: 9090, NoSync: true},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("SADOKU_SOURCE", tc.source)
			t.Setenv("PORT", tc.port)
			t.Setenv("SADOKU_TRUST_FORWARDED_PREFIX", tc.trust)
			t.Setenv("SADOKU_COMMENTS_DIR", "/custom/comments")
			called := false
			err := Execute(t.Context(), append(args, tc.flags...), io.Discard, func(_ context.Context, got StartOptions, _ config.Settings) error {
				called = true
				if got != tc.want {
					t.Errorf("start options = %+v, want %+v", got, tc.want)
				}
				if dir, err := config.CommentsDirectory(); err != nil || dir != "/custom/comments" {
					t.Errorf("configured comments directory changed: %q, %v", dir, err)
				}
				return nil
			})
			if err != nil || !called {
				t.Fatalf("start: called=%t, err=%v", called, err)
			}
		})
	}
}

func TestStartContainerRejectsInvalidEnvironment(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	t.Setenv(previewRootEnv, t.TempDir())
	t.Setenv("SADOKU_SOURCE", "/app/README.md")
	for _, tc := range []struct{ port, trust, wantError string }{
		{port: "8080", trust: "yes", wantError: "SADOKU_TRUST_FORWARDED_PREFIX must be true or false"},
		{port: "65536", trust: "false", wantError: "Invalid port"},
	} {
		t.Run(tc.wantError, func(t *testing.T) {
			t.Setenv("PORT", tc.port)
			t.Setenv("SADOKU_TRUST_FORWARDED_PREFIX", tc.trust)
			err := Execute(t.Context(), []string{"start"}, io.Discard, func(context.Context, StartOptions, config.Settings) error {
				t.Fatal("started the server with invalid environment")
				return nil
			})
			if err == nil || !strings.Contains(err.Error(), tc.wantError) {
				t.Fatalf("start error = %v, want %q", err, tc.wantError)
			}
		})
	}
}

func TestStartRequiresSourceOutsidePreviewImage(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	t.Setenv(previewRootEnv, "")
	t.Setenv("PORT", "not-a-port")
	t.Setenv("SADOKU_SOURCE", "ignored.md")
	called := false
	start := func(_ context.Context, got StartOptions, _ config.Settings) error {
		called = true
		if want := (StartOptions{Source: "README.md", Host: "127.0.0.1", Port: 3334, Open: true}); got != want {
			t.Errorf("start options = %+v, want %+v", got, want)
		}
		return nil
	}
	if err := Execute(t.Context(), []string{"start"}, io.Discard, start); err == nil || called {
		t.Fatalf("start without a source: called=%t, err=%v", called, err)
	}
	if err := Execute(t.Context(), []string{"start", "README.md"}, io.Discard, start); err != nil || !called {
		t.Fatalf("start with a source: called=%t, err=%v", called, err)
	}
}
