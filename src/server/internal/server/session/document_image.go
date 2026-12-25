package session

import (
	"io/fs"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"syscall"
)

// OpenDocumentImage resolves an image reference within a local preview's root.
func (s *Session) OpenDocumentImage(id int64, reference string) (*os.File, error) {
	s.Mu.Lock()
	source, root := s.Sources[id], s.Root
	s.Mu.Unlock()
	if !filepath.IsAbs(source) || !filepath.IsAbs(root) {
		return nil, fs.ErrNotExist
	}

	ref, err := url.Parse(reference)
	if err != nil || ref.IsAbs() || ref.Host != "" || ref.Path == "" ||
		strings.HasPrefix(ref.Path, "/") || strings.ContainsAny(ref.Path, "\\\x00") {
		return nil, fs.ErrNotExist
	}
	documentDir, err := filepath.Rel(root, filepath.Dir(source))
	if err != nil || !filepath.IsLocal(documentDir) {
		return nil, fs.ErrNotExist
	}
	relative, err := filepath.Localize(path.Join(filepath.ToSlash(documentDir), ref.Path))
	if err != nil {
		return nil, err
	}

	dir, err := os.OpenRoot(root)
	if err != nil {
		return nil, err
	}
	defer func() { _ = dir.Close() }()
	// Check and open relative to the same directory handle. Lstat rejects
	// symlinks, and Root keeps the open confined if a component changes.
	for parent := filepath.Dir(relative); parent != "."; parent = filepath.Dir(parent) {
		info, err := dir.Lstat(parent)
		if err != nil || !info.IsDir() {
			return nil, fs.ErrNotExist
		}
	}
	info, err := dir.Lstat(relative)
	if err != nil || !info.Mode().IsRegular() {
		return nil, fs.ErrNotExist
	}
	// Avoid blocking if the file is replaced with a pipe before the open.
	return dir.OpenFile(relative, os.O_RDONLY|syscall.O_NONBLOCK, 0)
}
