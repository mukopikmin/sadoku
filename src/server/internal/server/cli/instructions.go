package cli

import (
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
	"github.com/spf13/cobra"
)

func (c *commandLine) runInstruction(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	ctx := cmd.Context()
	var documentID int64
	if !c.on("global") {
		s, err := c.documentSession(ctx, repo, false)
		if err != nil {
			return err
		}
		documentID = s.Documents[0].ID
	}

	instructions := usecase.NewInstructions(repo)
	var content string
	var err error
	if cmd.Name() == "set" {
		content, err = instructions.Set(ctx, documentID, c.value("content"))
	} else {
		content, err = instructions.Get(ctx, documentID)
	}
	if err != nil {
		return commandError("instruction", err)
	}
	return printJSON(cmd.OutOrStdout(), map[string]string{"content": content})
}
