package cli

import (
	"context"
	"fmt"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/session"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
	"github.com/spf13/cobra"
)

func (c *commandLine) runTag(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	ctx, out := cmd.Context(), cmd.OutOrStdout()
	tags := usecase.NewTags(repo)
	switch cmd.Name() {
	case "list":
		list, err := tags.List(ctx)
		if err != nil {
			return err
		}
		result := []object{}
		for _, tag := range sortedTags(list) {
			result = append(result, tagOutput(tag, true))
		}
		return printJSON(out, result)
	case "add":
		tag, err := tags.Create(ctx, c.value("name"))
		if err != nil {
			return err
		}
		return printJSON(out, tagOutput(tag, false))
	case "delete":
		id := c.ids[0]
		if err := tags.Delete(ctx, id); err != nil {
			return err
		}
		_, err := fmt.Fprintf(out, "Deleted tag %d.\n", id)
		return err
	default:
		return fmt.Errorf("invalid tag operation")
	}
}

func (c *commandLine) selectDocument(ctx context.Context, repo *repository.Repository, comment bool) (*model.Document, error) {
	source := c.value("source")
	id := c.documentID
	hasDocument := c.has("document")
	docs, err := repo.Documents(ctx)
	if err != nil {
		return nil, err
	}
	var selected *model.Document
	if hasDocument {
		if id > maxSafeInteger {
			return nil, fmt.Errorf("document ID must be an integer >= 1")
		}
		for i := range docs {
			if docs[i].ID == id {
				selected = &docs[i]
			}
		}
	} else {
		identity, _, _ := session.Source(source)
		for i := range docs {
			if docs[i].FilePath == identity {
				selected = &docs[i]
			}
		}
		if selected == nil && c.on("ensure-document") && comment {
			doc, e := repo.Ensure(ctx, identity)
			if e != nil {
				return nil, e
			}
			selected = &doc
		}
	}
	if selected == nil {
		if hasDocument {
			return nil, fmt.Errorf("Document not found: %d", id)
		}
		identity, _, _ := session.Source(source)
		if comment {
			return nil, fmt.Errorf("Document is not registered: %s. Pass --ensure-document to register it.", identity)
		}
		return nil, fmt.Errorf("Document is not registered: %s. Run `sadoku document add %s` first.", identity, identity)
	}
	return selected, nil
}

func (c *commandLine) runMemory(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	ctx, out := cmd.Context(), cmd.OutOrStdout()
	doc, err := c.selectDocument(ctx, repo, false)
	if err != nil {
		return err
	}
	var id int64
	if len(c.ids) > 0 {
		id = c.ids[0]
		if id > maxSafeInteger {
			return fmt.Errorf("note ID must be an integer >= 1")
		}
	}
	memories := usecase.NewMemories(repo)
	switch cmd.Name() {
	case "list":
		notes, err := memories.List(ctx, doc.ID)
		if err != nil {
			return err
		}
		result := []object{}
		for _, n := range notes {
			result = append(result, noteOutput(n))
		}
		return printJSON(out, object{{"document", documentOutput(*doc, false)}, {"memories", result}})
	case "delete":
		if err := memories.Delete(ctx, doc.ID, id); err != nil {
			return err
		}
		_, err = fmt.Fprintf(out, "Deleted memory %d.\n", id)
		return err
	case "add", "update":
		content := strings.ReplaceAll(strings.ReplaceAll(c.value("content"), "\r\n", "\n"), "\r", "\n")
		content = strings.TrimRight(content, "\n")
		var note model.Note
		if cmd.Name() == "add" {
			note, err = memories.Create(ctx, doc.ID, content)
		} else {
			note, err = memories.Update(ctx, doc.ID, id, content)
		}
		if err != nil {
			return err
		}
		return printJSON(out, noteOutput(note))
	default:
		return fmt.Errorf("invalid memory operation")
	}
}
