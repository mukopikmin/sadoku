package usecase

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/model"
)

// CreateDocumentFile creates the file before registration so a preview can track
// the new path even if a later database operation fails.
func CreateDocumentFile(root, directory, filename, titleInput string) (model.Document, error) {
	name, title, err := model.NormalizeNewDocument(directory, filename, titleInput)
	if err != nil {
		return model.Document{}, FromModelError(err)
	}
	settings, _, err := config.Read()
	if err != nil {
		return model.Document{}, err
	}
	if !model.HasMarkdownExtension(name, settings.MarkdownExtensions) {
		return model.Document{}, Fail("invalid_argument", "Use a configured Markdown file extension.")
	}
	path := filepath.Join(root, filepath.FromSlash(directory), name)
	if err := createLocalDocument(root, directory, name); err != nil {
		return model.Document{}, err
	}

	rel, _ := filepath.Rel(root, path)
	return model.Document{
		FilePath: path, RelativePath: filepath.ToSlash(rel), Title: name,
		DisplayTitle: title, Tags: []model.Tag{},
	}, nil
}

// RegisterCreatedDocument saves the title and empty initial snapshot of a new file.
func RegisterCreatedDocument(ctx context.Context, documents DocumentRepository, revisions RevisionRepository, file model.Document) (model.Document, error) {
	doc, err := documents.Ensure(ctx, file.FilePath)
	if err != nil {
		return model.Document{}, createdDocumentRegistrationFailure()
	}
	if err = documents.SetTitle(ctx, doc.ID, file.DisplayTitle); err != nil {
		return model.Document{}, createdDocumentRegistrationFailure()
	}
	if err = revisions.InitializeSnapshot(ctx, doc.ID, ""); err != nil {
		return model.Document{}, createdDocumentRegistrationFailure()
	}
	file.ID = doc.ID
	return file, nil
}

func createdDocumentRegistrationFailure() error {
	return Fail("internal", "The file was created, but could not be added to the preview. Reload the document list to load it.")
}

func createLocalDocument(root, directory, filename string) (err error) {
	defer func() {
		if errors.Is(err, os.ErrPermission) {
			err = Fail("failed_precondition", "The destination directory is not writable.")
		}
	}()
	parent, err := filepath.EvalSymlinks(root)
	if err != nil {
		return err
	}
	for _, part := range strings.Split(directory, "/") {
		if part == "" {
			continue
		}
		parent = filepath.Join(parent, part)
		info, err := os.Lstat(parent)
		if errors.Is(err, os.ErrNotExist) {
			return Fail("invalid_argument", "The destination directory no longer exists.")
		}
		if err != nil {
			return err
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return Fail("invalid_argument", "Choose an existing directory without symbolic links.")
		}
	}
	destination := filepath.Join(parent, filename)
	// Existing folders and symbolic links count as name conflicts too.
	if _, err := os.Lstat(destination); err == nil {
		return Fail("already_exists", "A file or folder with this name already exists.")
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	file, err := os.OpenFile(destination, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if errors.Is(err, os.ErrExist) {
		return Fail("already_exists", "A file or folder with this name already exists.")
	}
	if err != nil {
		return err
	}
	return file.Close()
}
