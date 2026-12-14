package session

import (
	"bytes"
	"crypto/rand"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/mukopikmin/sadoku/internal/server/model"
	u "github.com/mukopikmin/sadoku/internal/server/usecase"
)

const maxDiffTargetBytes = 32 << 20

func (s *Session) applyFileDiff(doc model.Document, source string) (any, error) {
	_, _, remote := Source(s.Sources[doc.ID])
	if remote || s.GitHub != nil || doc.Deleted {
		return nil, u.Fail("failed_precondition", "Open a local document to apply a patch.")
	}
	diff, err := u.ParseFileDiff(source)
	if err != nil {
		return nil, err
	}
	name, err := localDiffPath(diff.Path)
	if err != nil {
		return nil, err
	}
	if err = SafeLocal(s.Root, filepath.Join(s.Root, name), false); err != nil {
		if os.IsNotExist(err) {
			return nil, u.Fail("not_found", "The patch target does not exist in the open folder.")
		}
		return nil, err
	}
	root, err := os.OpenRoot(s.Root)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	contents, info, err := readDiffTarget(root, name)
	if err != nil {
		return nil, err
	}
	if len(contents) > maxDiffTargetBytes || !utf8.Valid(contents) || bytes.ContainsRune(contents, 0) {
		return nil, u.Fail("failed_precondition", "The patch target must be a UTF-8 text file of at most 32 MiB.")
	}
	updated, err := diff.Apply(string(contents))
	if err != nil {
		return nil, err
	}
	if err = replaceDiffTarget(root, name, info, contents, updated); err != nil {
		return nil, err
	}
	return map[string]string{"relativePath": diff.Path}, nil
}

func localDiffPath(path string) (string, error) {
	name, err := filepath.Localize(path)
	if err != nil || name == "." {
		return "", u.Fail("invalid_argument", "Use a relative file path inside the open folder.")
	}
	for _, component := range strings.Split(path, "/") {
		if invalidFilename.MatchString(component) || reservedFilename.MatchString(component) || strings.HasSuffix(component, ".") || strings.HasSuffix(component, " ") || strings.EqualFold(component, ".git") {
			return "", u.Fail("invalid_argument", "Use a relative file path inside the open folder.")
		}
	}
	return name, nil
}

func readDiffTarget(root *os.Root, name string) ([]byte, os.FileInfo, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, u.Fail("failed_precondition", "The patch target must be a regular file.")
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = file.Close() }()
	contents, err := io.ReadAll(io.LimitReader(file, maxDiffTargetBytes+1))
	return contents, info, err
}

func replaceDiffTarget(root *os.Root, name string, info os.FileInfo, original []byte, updated string) error {
	// Create and rename the temporary file through the open root so a directory
	// moved or replaced during the request cannot redirect writes outside it.
	temp := filepath.Join(filepath.Dir(name), ".sadoku-"+rand.Text())
	file, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer func() { _ = root.Remove(temp) }()
	if err = file.Chmod(info.Mode().Perm()); err == nil {
		_, err = io.WriteString(file, updated)
	}
	if err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}

	conflict := u.Fail("aborted", "The file changed while the patch was being applied. Check the current file and try again.")
	contents, latest, err := readDiffTarget(root, name)
	if err != nil || !os.SameFile(info, latest) || latest.Mode() != info.Mode() || !bytes.Equal(original, contents) {
		return conflict
	}
	return root.Rename(temp, name)
}
