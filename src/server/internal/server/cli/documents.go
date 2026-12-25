package cli

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/session"
	"github.com/spf13/cobra"
)

// Nil means omitted; a pointer to nil or an empty slice explicitly clears it.
func (c *commandLine) documentAttributes() (**string, *[]int64, error) {
	var title **string
	if c.has("title") {
		text := c.value("title")
		value, err := model.NormalizeDisplayTitle(text)
		if err != nil {
			return nil, nil, fmt.Errorf("--title must be a single line without null characters.")
		}
		title = &value
	}
	var tags *[]int64
	if c.has("tags") {
		text := c.value("tags")
		ids := []int64{}
		seen := map[int64]bool{}
		if text != "" {
			for _, word := range strings.Split(text, ",") {
				id, err := number(word, "Tag ID", 1)
				if err != nil {
					return nil, nil, fmt.Errorf("--tags must be comma-separated positive safe integer IDs, or an empty string.")
				}
				if !seen[id] {
					ids = append(ids, id)
					seen[id] = true
				}
			}
		}
		if err := model.ValidateDocumentTagCount(len(ids)); err != nil {
			return nil, nil, err
		}
		tags = &ids
	}
	return title, tags, nil
}

func (c *commandLine) addDocument(cmd *cobra.Command, args []string, repo *repository.Repository) error {
	ctx, source, out := cmd.Context(), args[0], cmd.OutOrStdout()
	title, tags := c.title, c.tags
	identity, path, remote := session.Source(source)
	var doc model.Document
	var err error
	if c.on("create") {
		if remote || model.TrimSpace(source) == "" || strings.HasSuffix(source, "/") || strings.HasSuffix(source, "\\") || filepath.Base(source) == "." || filepath.Base(source) == ".." {
			return fmt.Errorf("--create requires a local Markdown filename.")
		}
		// Check tag references before creating a file that cannot be rolled back.
		if tags != nil {
			known, err := repo.Tags(ctx, 0)
			if err != nil {
				return err
			}
			ids := map[int64]bool{}
			for _, tag := range known {
				ids[tag.ID] = true
			}
			for _, id := range *tags {
				if !ids[id] {
					return fmt.Errorf("Tag %d not found.", id)
				}
			}
		}
		// Creation adds the default extension before registering the document.
		filename := filepath.Base(path)
		if !strings.Contains(filename, ".") {
			filename += ".md"
		}
		if existing, found, err := repo.FindDocument(ctx, filepath.Join(filepath.Dir(path), filename)); err != nil {
			return err
		} else if found {
			return fmt.Errorf("Document is already registered: %d. Use `sadoku document update %d` to change its attributes.", existing.ID, existing.ID)
		}
		s := &session.Session{Root: filepath.Dir(path), CanCreate: true, Repositories: session.Repositories{Documents: repo, Revisions: repo}, Sources: map[int64]string{}}
		doc, err = s.CreateDocument(ctx, "", filepath.Base(source), c.value("title"))
		if err != nil {
			return documentError(err)
		}
		if tags != nil {
			doc, err = repo.UpdateDocumentAttributes(ctx, doc.ID, nil, tags)
			if err != nil {
				return err
			}
		}
	} else {
		doc, err = repo.RegisterDocument(ctx, identity, title, tags)
		if err != nil {
			return err
		}
	}
	// Preserve add's existing output unless tag state was explicitly requested.
	return printJSON(out, documentOutput(doc, tags != nil))
}

func listDocuments(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	ctx := cmd.Context()
	docs, err := repo.Documents(ctx)
	if err != nil {
		return err
	}
	for i := range docs {
		docs[i].Tags, err = repo.Tags(ctx, docs[i].ID)
		if err != nil {
			return err
		}
	}
	result := []object{}
	for _, doc := range docs {
		result = append(result, documentOutput(doc, true))
	}
	return printJSON(cmd.OutOrStdout(), result)
}

func (c *commandLine) updateDocument(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	doc, err := repo.UpdateDocumentAttributes(cmd.Context(), c.ids[0], c.title, c.tags)
	if err != nil {
		return err
	}
	return printJSON(cmd.OutOrStdout(), documentOutput(doc, true))
}

func (c *commandLine) inspectDocument(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	id := c.ids[0]
	if id > maxSafeInteger {
		return fmt.Errorf("document ID must be an integer >= 1")
	}
	ctx := cmd.Context()
	docs, err := repo.Documents(ctx)
	if err != nil {
		return err
	}
	for _, doc := range docs {
		if doc.ID == id {
			doc.Tags, err = repo.Tags(ctx, id)
			if err != nil {
				return err
			}
			return printJSON(cmd.OutOrStdout(), documentOutput(doc, true))
		}
	}
	return fmt.Errorf("Document not found: %d", id)
}
