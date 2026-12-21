package cli

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/session"
	"github.com/spf13/cobra"
)

func (c *commandLine) runTag(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	ctx, out, operation := cmd.Context(), cmd.OutOrStdout(), cmd.Name()
	s := &session.Session{Repositories: session.Repositories{Tags: repo}}
	in := session.Input{Name: model.TrimSpace(c.value("name"))}
	if operation == "add" {
		if err := model.ValidateTagName(in.Name); err != nil {
			return err
		}
	}
	op := ""
	switch operation {
	case "list":
		op = "ListTags"
	case "add":
		op = "CreateTag"
	case "delete":
		in.ID = session.ID(c.ids[0])
		op = "DeleteTag"
	default:
		return fmt.Errorf("invalid tag operation")
	}
	result, err := s.Invoke(ctx, op, in)
	if err != nil {
		if err.Error() == "Tag not found." {
			return fmt.Errorf("Tag %d not found.", in.ID)
		}
		if err.Error() == "A tag with this name already exists." {
			return fmt.Errorf("Tag name already exists.")
		}
		return err
	}
	if operation == "delete" {
		_, err = fmt.Fprintf(out, "Deleted tag %d.\n", in.ID)
		return err
	}
	if operation == "list" {
		tags := []object{}
		for _, tag := range sortedTags(result.(map[string]any)["tags"].([]model.Tag)) {
			tags = append(tags, tagOutput(tag, true))
		}
		return printJSON(out, tags)
	}
	return printJSON(out, tagOutput(result.(model.Tag), false))
}

func (c *commandLine) documentSession(ctx context.Context, repo *repository.Repository, comment bool) (*session.Session, error) {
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
	fetch := selected.FilePath
	if c.has("source") {
		_, fetch, _ = session.Source(source)
	}
	s := &session.Session{Root: filepath.Dir(selected.FilePath), Documents: []model.Document{*selected}, Sources: map[int64]string{selected.ID: fetch}, Repositories: session.Repositories{Comments: repo, Notes: repo}}
	return s, nil
}

func (c *commandLine) runInstruction(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	var id int64
	if !c.on("global") {
		s, err := c.documentSession(cmd.Context(), repo, false)
		if err != nil {
			return err
		}
		id = s.Documents[0].ID
	}
	return executeInstructionValue(cmd.Context(), repo, id, cmd.Name(), c.value("content"), cmd.OutOrStdout())
}

func (c *commandLine) runMemory(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	ctx, out, operation := cmd.Context(), cmd.OutOrStdout(), cmd.Name()
	s, err := c.documentSession(ctx, repo, false)
	if err != nil {
		return err
	}
	selected := s.Documents[0]
	in := session.Input{DocumentID: session.ID(selected.ID)}
	if len(c.ids) > 0 {
		if c.ids[0] > maxSafeInteger {
			return fmt.Errorf("note ID must be an integer >= 1")
		}
		in.MemoryID = session.ID(c.ids[0])
	}
	if operation == "add" || operation == "update" {
		content := strings.ReplaceAll(strings.ReplaceAll(c.value("content"), "\r\n", "\n"), "\r", "\n")
		content = strings.TrimRight(content, "\n")
		if err := model.ValidateNoteContent(content); err != nil {
			return commandError("memory", err)
		}
		n, err := repo.SaveNote(ctx, "memory", model.Note{ID: int64(in.MemoryID), DocumentID: selected.ID, Content: content})
		if err != nil {
			return commandError("memory", err)
		}
		return printJSON(out, noteOutput(n))
	}
	op := "ListMemories"
	if operation == "delete" {
		op = "DeleteMemory"
	}
	result, err := s.Invoke(ctx, op, in)
	if err != nil {
		return commandError("memory", err)
	}
	if op == "ListMemories" {
		notes := []object{}
		for _, n := range result.(map[string]any)["memories"].([]model.Note) {
			notes = append(notes, noteOutput(n))
		}
		return printJSON(out, object{{"document", documentOutput(selected, false)}, {"memories", notes}})
	}
	_, err = fmt.Fprintf(out, "Deleted memory %d.\n", in.MemoryID)
	return err
}
