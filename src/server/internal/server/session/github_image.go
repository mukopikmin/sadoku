package session

import (
	"context"
	"io/fs"
	"net/url"
	"path"
	"strings"
	"time"
	"unicode"

	u "github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (s *Session) ReadGitHubImage(ctx context.Context, id int64, ref, source string) ([]byte, error) {
	s.Mu.Lock()
	pull := s.GitHub
	doc, err := s.Find(id)
	s.Mu.Unlock()
	if err != nil {
		return nil, err
	}
	if pull == nil || ref == "" || ref != pull.HeadSHA {
		return nil, u.Fail("not_found", "GitHub revision not found.")
	}

	target, err := url.Parse(source)
	if err != nil || target.Scheme != "" || target.Host != "" || strings.HasPrefix(source, "//") ||
		target.Path == "" || strings.Contains(target.Path, "\\") || strings.ContainsFunc(target.Path, unicode.IsControl) {
		return nil, u.Fail("invalid_argument", "Invalid GitHub image path.")
	}
	filename, rooted := strings.CutPrefix(target.Path, "/")
	if rooted {
		filename = path.Clean(filename)
	} else {
		filename = path.Join(path.Dir(doc.RelativePath), filename)
	}
	if filename == "." || !fs.ValidPath(filename) {
		return nil, u.Fail("invalid_argument", "Invalid GitHub image path.")
	}

	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	// GitHub CLI versions can attempt text decoding for the raw+json media type.
	data, err := runGitHubCommand(ctx, pull.contentsEndpoint(filename), nil, "application/vnd.github.raw", 32<<20)
	if err != nil {
		return nil, u.Fail("not_found", "GitHub image unavailable.")
	}
	return data, nil
}
