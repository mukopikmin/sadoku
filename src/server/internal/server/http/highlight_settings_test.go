package http_test

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1/previewv1connect"
	"github.com/mukopikmin/sadoku/internal/server/config"
)

func TestAppearanceSettingsRoundTrip(t *testing.T) {
	type appearance struct {
		highlightBoundaries, htmlComments, wideLayout, wideTables, inlineComments bool
	}
	for _, transport := range []string{"REST", "JSON", "Protobuf"} {
		t.Run(transport, func(t *testing.T) {
			_, server, _ := setup(t)
			options := []connect.ClientOption{}
			if transport == "JSON" {
				options = append(options, connect.WithProtoJSON())
			}
			client := previewv1connect.NewPreviewServiceClient(server.Client(), server.URL, options...)
			ctx := context.Background()
			check := func(want appearance) {
				t.Helper()
				stored, _, err := config.Read()
				if got := (appearance{stored.ShowHighlightBoundaries, stored.ShowHTMLComments, stored.WideLayout, stored.WideTables, stored.InlineComments}); err != nil || got != want {
					t.Fatalf("stored appearance settings: got %+v, want %+v, error %v", got, want, err)
				}
				if transport == "REST" {
					body := restRequest(ctx, t, server.URL, "GET", "/__sadoku/settings", "", "", 200)
					var settings config.Settings
					err := json.Unmarshal(body, &settings)
					if got := (appearance{settings.ShowHighlightBoundaries, settings.ShowHTMLComments, settings.WideLayout, settings.WideTables, settings.InlineComments}); err != nil || got != want {
						t.Fatalf("REST settings: got %+v, want %+v, error %v", got, want, err)
					}
				} else {
					settings, err := client.GetSettings(ctx, connect.NewRequest(&pb.GetSettingsRequest{}))
					if err != nil {
						t.Fatal(err)
					}
					if got := (appearance{settings.Msg.GetShowHighlightBoundaries(), settings.Msg.GetShowHtmlComments(), settings.Msg.GetWideLayout(), settings.Msg.GetWideTables(), settings.Msg.GetInlineComments()}); got != want {
						t.Fatalf("RPC settings: got %+v, want %+v", got, want)
					}
				}
			}
			check(appearance{htmlComments: true})
			for _, options := range []appearance{
				{highlightBoundaries: true},
				{htmlComments: true, wideLayout: true},
				{wideTables: true},
				{inlineComments: true},
				{},
				{highlightBoundaries: true, htmlComments: true, wideLayout: true, wideTables: true, inlineComments: true},
			} {
				if transport == "REST" {
					body := fmt.Sprintf(`{
						"theme":"light", "codeWrap":"scroll", "fontScale":1, "maxDepth":2, "maxFiles":20,
						"excludedDirectories":[], "markdownExtensions":[".md"],
						"showHighlightBoundaries":%t, "showHtmlComments":%t,
						"wideLayout":%t, "wideTables":%t, "inlineComments":%t
					}`, options.highlightBoundaries, options.htmlComments, options.wideLayout, options.wideTables, options.inlineComments)
					restRequest(ctx, t, server.URL, "PUT", "/__sadoku/settings", body, "application/json", 200)
				} else {
					_, err := client.UpdateSettings(ctx, connect.NewRequest(&pb.UpdateSettingsRequest{
						Theme: "light", CodeWrap: "scroll", FontScale: 1, MaxDepth: 2, MaxFiles: 20,
						MarkdownExtensions:      []string{".md"},
						ShowHighlightBoundaries: options.highlightBoundaries,
						ShowHtmlComments:        options.htmlComments,
						WideLayout:              &options.wideLayout,
						WideTables:              &options.wideTables,
						InlineComments:          &options.inlineComments,
					}))
					if err != nil {
						t.Fatal(err)
					}
				}
				check(options)
			}
			want := appearance{wideLayout: true, wideTables: true, inlineComments: true}
			if transport == "REST" {
				restRequest(ctx, t, server.URL, "PUT", "/__sadoku/settings", `{"theme":"dark","codeWrap":"wrap","fontScale":1,"maxDepth":2,"maxFiles":20}`, "application/json", 200)
				want.highlightBoundaries, want.htmlComments = true, true
			} else {
				_, err := client.UpdateSettings(ctx, connect.NewRequest(&pb.UpdateSettingsRequest{
					Theme: "dark", CodeWrap: "wrap", FontScale: 1, MaxDepth: 2, MaxFiles: 20, MarkdownExtensions: []string{".md"},
				}))
				if err != nil {
					t.Fatal(err)
				}
			}
			check(want)
		})
	}
}
