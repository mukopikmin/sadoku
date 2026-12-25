package session

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
	whatwg "github.com/nlnwa/whatwg-url/url"
	"golang.org/x/text/encoding/unicode"
)

type Session struct {
	Mu              sync.Mutex
	Root            string
	Documents       []model.Document
	Sources         map[int64]string
	CommentIDs      map[int64]int64
	CanCreate       bool
	PullRequest     any
	GitHub          *Pull
	Repositories    Repositories
	invalidations   map[chan struct{}]struct{}
	exporting       atomic.Bool
	restoring       sync.Map
	directoryStatus *DirectoryStatus
	directoryConfig config.Settings
	createdPaths    map[string]struct{}
	ReadRemote      func(context.Context, string) (string, error)
}

func (s *Session) ExportInProgress() bool { return s.exporting.Load() }

func Source(input string) (identity, fetch string, remote bool) {
	parsed := parseHTTPURL(input)
	if parsed != nil {
		if pull := parsePullURL(parsed); pull != nil {
			return pull.URL, pull.URL, true
		}
		full := parsed.Href(false)
		parsed.SetSearch("")
		parsed.SetHash("")
		return parsed.Href(false), full, true
	}
	abs, _ := filepath.Abs(input)
	return abs, abs, false
}

// Persistent identities must follow JavaScript URL rules, including IDNA,
// default ports, escaped dot segments, and special-scheme URL syntax.
func parseHTTPURL(input string) *whatwg.Url {
	parsed, err := whatwg.Parse(input)
	if err != nil || parsed == nil || (parsed.Scheme() != "http" && parsed.Scheme() != "https") {
		return nil
	}
	return parsed
}

var errRedirectLimit = errors.New("Fetch failed: Maximum number of redirects (20) reached")

func ReadMarkdown(ctx context.Context, source string) (string, error) {
	_, fetch, remote := Source(source)
	if !remote {
		b, err := os.ReadFile(source)
		return decodeText(b, false), err
	}
	req, err := http.NewRequestWithContext(ctx, "GET", fetch, nil)
	if err != nil {
		return "", err
	}
	client := &http.Client{Timeout: 30 * time.Second, CheckRedirect: func(_ *http.Request, via []*http.Request) error {
		if len(via) > 20 {
			return errRedirectLimit
		}
		return nil
	}}
	resp, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		if errors.Is(err, errRedirectLimit) {
			return "", errRedirectLimit
		}
		return "", fmt.Errorf("fetch failed")
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("Failed to fetch Markdown URL: %s", strings.TrimRight(resp.Status, " \t\r\n"))
	}
	if resp.StatusCode == 204 || resp.StatusCode == 205 {
		return "", nil
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, (32<<20)+1))
	if err == nil && len(b) > 32<<20 {
		return "", fmt.Errorf("remote Markdown exceeds 32 MiB")
	}
	return decodeText(b, true), err
}

func decodeText(data []byte, remote bool) string {
	decoder := unicode.UTF8.NewDecoder()
	if remote {
		decoder = unicode.UTF8BOM.NewDecoder()
	}
	text, _ := decoder.Bytes(data)
	return string(text)
}
func New(ctx context.Context, input string, repositories Repositories, settings config.Settings) (*Session, error) {
	s := &Session{Repositories: repositories, Sources: map[int64]string{}, Documents: []model.Document{}}
	if pull := ParsePull(input); pull != nil {
		if err := s.preparePull(ctx, pull, settings); err != nil {
			return nil, err
		}
		return s, nil
	}
	identity, source, remote := Source(input)
	info, err := os.Stat(source)
	if !remote && err != nil {
		return nil, err
	}
	if remote || !info.IsDir() {
		s.Root = filepath.Dir(identity)
		d, err := repositories.Documents.Ensure(ctx, identity)
		if err != nil {
			return nil, err
		}
		d.RelativePath = filepath.Base(identity)
		if remote {
			parsed := parseHTTPURL(identity)
			d.RelativePath = path.Base(parsed.Pathname())
		}
		d.Title = d.RelativePath
		d.Tags = []model.Tag{}
		s.Documents = append(s.Documents, d)
		s.Sources[d.ID] = source
	} else {
		s.Root = source
		s.CanCreate = true
		s.directoryStatus = &DirectoryStatus{State: "loading"}
	}
	return s, nil
}

func Within(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}
func (s *Session) Find(id int64) (model.Document, error) {
	if err := usecase.PositiveID(id); err != nil {
		return model.Document{}, usecase.Fail("not_found", "Document not found.")
	}
	for _, d := range s.Documents {
		if d.ID == id {
			return d, nil
		}
	}
	return model.Document{}, usecase.Fail("not_found", "Document not found.")
}
func (s *Session) Read(ctx context.Context, id int64) (string, error) {
	source, ok := s.Sources[id]
	if !ok {
		return "", usecase.Fail("not_found", "Document not found.")
	}
	if s.ReadRemote != nil {
		return s.ReadRemote(ctx, source)
	}
	return ReadMarkdown(ctx, source)
}

// Called with Mu held: capture the immutable source before letting other
// requests proceed, and restore the lock before touching session state again.
func (s *Session) readOutsideLock(ctx context.Context, source string) (string, error) {
	read := s.ReadRemote
	if read == nil {
		read = ReadMarkdown
	}
	s.Mu.Unlock()
	defer s.Mu.Lock()
	return read(ctx, source)
}

// ResolveLocal canonicalizes the selected root and rejects symbolic links below it.
func ResolveLocal(root, path string, allowMissing bool) (string, error) {
	if !Within(root, path) {
		return "", usecase.Fail("failed_precondition", "Choose a local file inside the open folder without symbolic links.")
	}
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", err
	}
	relative, err := filepath.Rel(root, path)
	if err != nil {
		return "", err
	}
	destination := filepath.Join(realRoot, relative)
	current := realRoot
	parts := strings.Split(relative, string(filepath.Separator))
	for i, part := range parts {
		current = filepath.Join(current, part)
		info, err := os.Lstat(current)
		if allowMissing && i == len(parts)-1 && os.IsNotExist(err) {
			return destination, nil
		}
		if err != nil {
			return "", err
		}
		if info.Mode()&os.ModeSymlink != 0 || (i < len(parts)-1 && !info.IsDir()) || (i == len(parts)-1 && !info.Mode().IsRegular()) {
			return "", usecase.Fail("failed_precondition", "Choose a local file inside the open folder without symbolic links.")
		}
	}
	return destination, nil
}
func SafeLocal(root, path string, allowMissing bool) error {
	_, err := ResolveLocal(root, path, allowMissing)
	return err
}

func (s *Session) CommentDocumentID(id int64) int64 {
	if mapped := s.CommentIDs[id]; mapped != 0 {
		return mapped
	}
	return id
}

// GitHub document registration and comment storage have separate identities.
// Read a missing comment identity without creating a persistent document row.
func (s *Session) commentStorage(ctx context.Context, id int64, create bool) (int64, string, error) {
	identity, _, _ := Source(s.Sources[id])
	if s.GitHub == nil {
		return id, identity, nil
	}
	if mapped := s.CommentIDs[id]; mapped != 0 {
		return mapped, identity, nil
	}
	document, found, err := s.Repositories.Documents.FindDocument(ctx, identity)
	if err != nil {
		return 0, identity, err
	}
	if !found && create {
		document, err = s.Repositories.Documents.Ensure(ctx, identity)
		found = err == nil
	}
	if found {
		if s.CommentIDs == nil {
			s.CommentIDs = map[int64]int64{}
		}
		s.CommentIDs[id] = document.ID
		return document.ID, identity, nil
	}
	return 0, identity, err
}

// commentAccess is used with Mu held. Markdown reads temporarily release it.
func (s *Session) commentAccess(id int64) usecase.CommentAccess {
	return usecase.CommentAccess{
		Read: func(ctx context.Context) (model.Comments, error) {
			return s.readComments(ctx, id)
		},
		ReadMarkdown: func(ctx context.Context) (string, error) {
			source := s.Sources[id]
			markdown, err := s.readOutsideLock(ctx, source)
			if s.Sources[id] != source {
				return "", usecase.Fail("aborted", "The document changed. Reload it and try again.")
			}
			return markdown, err
		},
		MatchesRevision: func(ctx context.Context, revisionID int64, markdown string) (bool, error) {
			return s.Repositories.Revisions.MatchesRevision(ctx, id, revisionID, markdown)
		},
		Save: func(ctx context.Context, comments model.Comments) error {
			return s.saveComments(ctx, id, comments)
		},
		SaveEdits: func(ctx context.Context, version int64, snapshot *string, edits []model.CommentEdit) error {
			storageID, _, err := s.commentStorage(ctx, id, true)
			if err != nil {
				return err
			}
			return s.Repositories.Comments.SaveCommentEdits(ctx, storageID, version, snapshot, edits)
		},
	}
}

func (s *Session) readComments(ctx context.Context, id int64) (model.Comments, error) {
	storageID, identity, err := s.commentStorage(ctx, id, false)
	if err != nil {
		return model.Comments{}, err
	}
	if storageID == 0 {
		return model.Comments{FilePath: identity, Comments: []model.Comment{}}, nil
	}
	return s.Repositories.Comments.ReadComments(ctx, storageID)
}

func (s *Session) saveComments(ctx context.Context, id int64, comments model.Comments) error {
	storageID, _, err := s.commentStorage(ctx, id, true)
	if err != nil {
		return err
	}
	return s.Repositories.Comments.SaveComments(ctx, storageID, comments)
}
