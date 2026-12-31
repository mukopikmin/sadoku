package cli

import (
	"context"
	"fmt"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
	"github.com/spf13/cobra"
)

func (c *commandLine) runTag(cmd *cobra.Command, _ []string, data commandDatabase) error {
	ctx, out := cmd.Context(), cmd.OutOrStdout()
	tags := usecase.NewTags(data.repo)
	switch cmd.Name() {
	case "list":
		list, err := data.queries.ListTags(ctx)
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

func (c *commandLine) selectDocument(ctx context.Context, data commandDatabase, comment bool) (*model.Document, error) {
	if c.has("document") {
		id := c.documentID
		if id > maxSafeInteger {
			return nil, fmt.Errorf("document ID must be an integer >= 1")
		}
		doc, found, err := data.queries.DocumentByID(ctx, id)
		if err != nil {
			return nil, err
		}
		if !found {
			return nil, fmt.Errorf("Document not found: %d", id)
		}
		return &doc, nil
	}
	identity, _, _ := usecase.Source(c.value("source"))
	doc, found, err := data.repo.FindDocument(ctx, identity)
	if err != nil {
		return nil, err
	}
	if !found && c.on("ensure-document") && comment {
		doc, err = data.repo.Ensure(ctx, identity)
		if err != nil {
			return nil, err
		}
		return &doc, nil
	}
	if !found {
		if comment {
			return nil, fmt.Errorf("Document is not registered: %s. Pass --ensure-document to register it.", identity)
		}
		return nil, fmt.Errorf("Document is not registered: %s. Run `sadoku document add %s` first.", identity, identity)
	}
	return &doc, nil
}

func (c *commandLine) runMemory(cmd *cobra.Command, _ []string, data commandDatabase) error {
	ctx, out := cmd.Context(), cmd.OutOrStdout()
	doc, err := c.selectDocument(ctx, data, false)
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
	memories := usecase.NewMemories(data.repo)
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
