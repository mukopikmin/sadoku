package cli

import (
	"io"

	"github.com/spf13/cobra"
)

func addCompletionCommands(c *commandLine, root *cobra.Command) {
	completion := group(root, "completion", "Generate or register shell completion")
	c.add(completion, "bash", "Generate the Bash completion script", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		return generateCompletion(cmd.Root(), cmd.OutOrStdout(), "bash")
	})
	c.add(completion, "zsh", "Generate the Zsh completion script", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		return generateCompletion(cmd.Root(), cmd.OutOrStdout(), "zsh")
	})
	c.add(completion, "install", "Register Bash and Zsh completion", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		return installCompletions(cmd.Context(), cmd.OutOrStdout())
	})
}

func generateCompletion(root *cobra.Command, out io.Writer, shell string) error {
	if shell == "zsh" {
		return root.GenZshCompletion(out)
	}
	return root.GenBashCompletionV2(out, true)
}

func completeSource(cmd *cobra.Command, args []string, toComplete string) ([]string, cobra.ShellCompDirective) {
	if len(args) == 0 {
		return nil, cobra.ShellCompDirectiveDefault
	}
	return cobra.NoFileCompletions(cmd, args, toComplete)
}

func registerFlagCompletion(cmd *cobra.Command, name string) {
	if _, ok := cmd.GetFlagCompletionFunc(name); ok {
		// The same flag definition can be shared by several commands.
		return
	}
	complete := cobra.NoFileCompletions
	switch {
	case name == "channel":
		complete = cobra.FixedCompletions([]string{"stable", "nightly"}, cobra.ShellCompDirectiveNoFileComp)
	case cmd.Flags().Lookup(name).Value.Type() == "bool":
		complete = cobra.FixedCompletions([]string{"true", "false"}, cobra.ShellCompDirectiveNoFileComp)
	}
	_ = cmd.RegisterFlagCompletionFunc(name, complete)
}
