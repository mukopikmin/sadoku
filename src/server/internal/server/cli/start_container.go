package cli

import (
	"fmt"
	"os"

	"github.com/spf13/cobra"
)

func (c *commandLine) runStartContainer(cmd *cobra.Command, _ []string) error {
	trustedPrefix := os.Getenv("SADOKU_TRUST_FORWARDED_PREFIX")
	switch trustedPrefix {
	case "", "false", "true":
	default:
		return fmt.Errorf("SADOKU_TRUST_FORWARDED_PREFIX must be true or false")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	source := os.Getenv("SADOKU_SOURCE")
	if source == "" {
		source = "/preview/documents"
		if err := os.Setenv("SADOKU_COMMENTS_DIR", "/preview/comments"); err != nil {
			return err
		}
	}
	args := []string{"start", source, "--host", "0.0.0.0", "--port", port, "--no-open", "--no-sync"}
	if trustedPrefix == "true" {
		args = append(args, "--trust-forwarded-prefix")
	}
	return Execute(cmd.Context(), args, cmd.OutOrStdout(), c.start)
}
