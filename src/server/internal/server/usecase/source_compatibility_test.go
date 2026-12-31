package usecase_test

import (
	"context"
	"encoding/json"
	"os"
	"reflect"
	"testing"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

type sourceRepository struct {
	usecase.DocumentRepository
	ensured string
}

func (r *sourceRepository) Ensure(ctx context.Context, path string) (model.Document, error) {
	r.ensured = path
	return model.Document{ID: 1, FilePath: path}, nil
}

func TestLegacySourceTranscripts(t *testing.T) {
	var fixture struct {
		Reference string
		Cases     []struct {
			Input, Identity, Fetch string
			Remote                 bool
			Title                  *string
			Pull                   *struct {
				Owner, Repo, URL string
				PullNumber       int
			}
		}
	}
	b, err := os.ReadFile("testdata/legacy_sources.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(b, &fixture); err != nil {
		t.Fatal(err)
	}
	if fixture.Reference != "368b47eb1ae18a84d428ce4367d25cb815584968" {
		t.Fatal("unknown source reference")
	}
	for _, test := range fixture.Cases {
		t.Run(test.Input, func(t *testing.T) {
			identity, fetch, remote := usecase.Source(test.Input)
			if remote != test.Remote || (remote && (identity != test.Identity || fetch != test.Fetch)) {
				t.Errorf("source: got (%q,%q,%v); want (%q,%q,%v)", identity, fetch, remote, test.Identity, test.Fetch, test.Remote)
			}
			pull := usecase.ParsePull(test.Input)
			if (pull == nil) != (test.Pull == nil) {
				t.Fatalf("pull recognition: %+v; want %+v", pull, test.Pull)
			}
			if pull != nil && !reflect.DeepEqual([]any{pull.Owner, pull.Repo, pull.URL, pull.Number}, []any{test.Pull.Owner, test.Pull.Repo, test.Pull.URL, test.Pull.PullNumber}) {
				t.Errorf("pull: %+v; want %+v", pull, test.Pull)
			}
			if test.Title != nil {
				repo := new(sourceRepository)
				s, err := usecase.NewSession(context.Background(), test.Input, usecase.SessionRepositories{Documents: repo}, config.Defaults())
				if err != nil {
					t.Fatal(err)
				}
				if len(s.Documents) != 1 || s.Documents[0].Title != *test.Title || s.Documents[0].RelativePath != *test.Title || repo.ensured != test.Identity || s.Sources[1] != test.Fetch {
					t.Errorf("session: %+v; stored %q, fetch %q; want title %q, identity %q, fetch %q", s.Documents, repo.ensured, s.Sources[1], *test.Title, test.Identity, test.Fetch)
				}
			}
		})
	}
}
