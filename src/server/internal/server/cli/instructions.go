package cli

import (
	"github.com/mukopikmin/sadoku/internal/server/usecase"
	"github.com/spf13/cobra"
)

func (c *commandLine) runInstruction(cmd *cobra.Command, _ []string, data commandDatabase) error {
	ctx := cmd.Context()
	var documentID int64
	if !c.on("global") {
		doc, err := c.selectDocument(ctx, data, false)
		if err != nil {
			return err
		}
		documentID = doc.ID
	}

	var content string
	var err error
	if cmd.Name() == "set" {
		content, err = usecase.NewInstructions(data.repo).Set(ctx, documentID, c.value("content"))
	} else {
		content, err = data.queries.Instruction(ctx, documentID)
	}
	if err != nil {
		return err
	}
	return printJSON(cmd.OutOrStdout(), map[string]string{"content": content})
}
