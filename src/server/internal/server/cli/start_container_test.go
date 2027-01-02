package cli

import (
	"context"
	"io"
	"strings"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/config"
)

func TestStartContainer(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	for _, tc := range []struct {
		name, source, port, trust string
		want                      StartOptions
		wantComments              string
	}{
		{
			name:         "bundled preview",
			want:         StartOptions{Source: "/preview/documents", Host: "0.0.0.0", Port: 8080, NoSync: true},
			wantComments: "/preview/comments",
		},
		{
			name: "custom source and Cloud Run port", source: "/app/docs/my guide.md", port: "9000", trust: "true",
			want:         StartOptions{Source: "/app/docs/my guide.md", Host: "0.0.0.0", Port: 9000, NoSync: true, TrustForwardedPrefix: true},
			wantComments: "/custom/comments",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("SADOKU_SOURCE", tc.source)
			t.Setenv("PORT", tc.port)
			t.Setenv("SADOKU_TRUST_FORWARDED_PREFIX", tc.trust)
			t.Setenv("SADOKU_COMMENTS_DIR", "/custom/comments")
			called := false
			err := Execute(context.Background(), []string{"start-container"}, io.Discard, func(_ context.Context, got StartOptions, _ config.Settings) error {
				called = true
				if got != tc.want {
					t.Errorf("start options = %+v, want %+v", got, tc.want)
				}
				if dir, err := config.CommentsDirectory(); err != nil || dir != tc.wantComments {
					t.Errorf("comments directory = %q, %v, want %q", dir, err, tc.wantComments)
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
	t.Setenv("SADOKU_SOURCE", "/app/README.md")
	for _, tc := range []struct{ port, trust, wantError string }{
		{port: "8080", trust: "yes", wantError: "SADOKU_TRUST_FORWARDED_PREFIX must be true or false"},
		{port: "65536", trust: "false", wantError: "Invalid port"},
	} {
		t.Run(tc.wantError, func(t *testing.T) {
			t.Setenv("PORT", tc.port)
			t.Setenv("SADOKU_TRUST_FORWARDED_PREFIX", tc.trust)
			err := Execute(context.Background(), []string{"start-container"}, io.Discard, func(context.Context, StartOptions, config.Settings) error {
				t.Fatal("started the server with invalid environment")
				return nil
			})
			if err == nil || !strings.Contains(err.Error(), tc.wantError) {
				t.Fatalf("start error = %v, want %q", err, tc.wantError)
			}
		})
	}
}
