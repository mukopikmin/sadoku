package cli

import (
	"context"
	"fmt"
	"io"
	"path/filepath"
	"slices"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/spf13/cobra"
	"github.com/spf13/pflag"
)

var Version = "0.0.0-dev"

func init() {
	// Double-clicking the Windows CLI must not introduce an interactive pause.
	cobra.MousetrapHelpText = ""
}

type StartOptions struct {
	Source, Host                                  string
	Port                                          int
	Open, KeepAlive, NoSync, TrustForwardedPrefix bool
	MaxDepth, MaxFiles                            *int
}
type Start func(context.Context, StartOptions, config.Settings) error

type commandLine struct {
	root       *cobra.Command
	leaves     []*cobra.Command
	flags      *pflag.FlagSet
	words      []string
	start      Start
	title      **string
	tags       *[]int64
	documentID int64
	ids        []int64
	sync       syncCommand
}
type runCommand = func(*cobra.Command, []string) error
type databaseCommand = func(*cobra.Command, []string, *repository.Repository) error

func withDatabase(run databaseCommand) runCommand {
	return func(cmd *cobra.Command, args []string) error {
		directory, err := config.CommentsDirectory()
		if err != nil {
			return err
		}
		path := filepath.Join(directory, "sadoku.sqlite3")
		database, err := db.OpenContext(cmd.Context(), path)
		if err != nil {
			return err
		}
		defer func() { _ = database.Close() }()
		return run(cmd, args, &repository.Repository{DB: database, Path: path})
	}
}

func (c *commandLine) bind(cmd *cobra.Command, validate cobra.PositionalArgs, run runCommand) {
	cmd.Args = func(cmd *cobra.Command, args []string) error {
		c.flags = cmd.Flags()
		if err := c.validateScope(cmd, args); err != nil {
			return err
		}
		if validate != nil {
			return validate(cmd, args)
		}
		return nil
	}
	cmd.RunE = func(cmd *cobra.Command, args []string) error {
		if c.on("version") {
			_, err := fmt.Fprintln(cmd.OutOrStdout(), "sadoku "+Version)
			return err
		}
		if run == nil {
			return usageError("Missing Markdown file or directory.")
		}
		return run(cmd, args)
	}
}

func (c *commandLine) group(parent *cobra.Command, name string) *cobra.Command {
	cmd := &cobra.Command{Use: name}
	c.bind(cmd, nil, nil)
	parent.AddCommand(cmd)
	return cmd
}

func (c *commandLine) add(parent *cobra.Command, use string, validate cobra.PositionalArgs, run runCommand, flags ...string) {
	cmd := &cobra.Command{Use: use}
	c.bind(cmd, validate, run)
	for _, name := range flags {
		// Shadow the inherited compatibility flag. Both reference the same value,
		// while Cobra records which flags belong to this particular command.
		local := *c.flags.Lookup(name)
		cmd.Flags().AddFlag(&local)
	}
	parent.AddCommand(cmd)
	c.leaves = append(c.leaves, cmd)
}

func newCommandLine(start Start) *commandLine {
	root := &cobra.Command{Use: "sadoku", SilenceErrors: true, SilenceUsage: true}
	root.CompletionOptions.DisableDefaultCmd = true
	c := &commandLine{root: root, flags: newFlags(), start: start}
	c.bind(root, nil, nil)
	root.PersistentFlags().AddFlagSet(c.flags)
	c.add(root, "start <file.md|directory|url> [--port <port>] [--host <host>] [--max-depth <depth>] [--max-files <count>] [--no-open] [--keep-alive] [--no-sync] [--trust-forwarded-prefix]", nil, c.runStart,
		"port", "host", "max-depth", "max-files", "no-open", "keep-alive", "no-sync", "trust-forwarded-prefix")
	document := c.group(root, "document")
	c.add(document, "add <file.md|url> [--create] [--title <text>] [--tags <id,...>]", arity(1), withDatabase(c.addDocument), "create", "title", "tags")
	c.add(document, "update <document-id> [--title <text>] [--tags <id,...>]", c.documentUpdateArgs, withDatabase(c.updateDocument), "title", "tags")
	c.add(document, "inspect <document-id>", c.oneID("Document ID"), withDatabase(c.inspectDocument))
	c.add(document, "list", arity(0), withDatabase(listDocuments))
	tag := c.group(root, "tag")
	c.add(tag, "add --name <name>", c.tagAddArgs, withDatabase(c.runTag), "name")
	c.add(tag, "delete <tag-id>", c.tagDeleteArgs, withDatabase(c.runTag))
	c.add(tag, "list", arity(0), withDatabase(c.runTag))
	const target = " (--document <id> | --source <file.md|url>)"
	const scope = " (--global | --document <id> | --source <file.md|url>)"
	instruction := c.group(root, "instruction")
	c.add(instruction, "get"+scope, c.noteArgs, withDatabase(c.runInstruction), "global", "document", "source")
	c.add(instruction, "set"+scope+" --content <text>", c.noteArgs, withDatabase(c.runInstruction), "global", "document", "source", "content")
	memory := c.group(root, "memory")
	c.add(memory, "list"+target, c.noteArgs, withDatabase(c.runMemory), "document", "source")
	c.add(memory, "add"+target+" --content <text>", c.noteArgs, withDatabase(c.runMemory), "document", "source", "content")
	c.add(memory, "update <memory-id>"+target+" --content <text>", c.noteArgs, withDatabase(c.runMemory), "document", "source", "content")
	c.add(memory, "delete <memory-id>"+target, c.noteArgs, withDatabase(c.runMemory), "document", "source")
	comment := c.group(root, "comment")
	c.add(comment, "list"+target, arity(0), withDatabase(c.runComments), "document", "source")
	c.add(comment, "add (--document <id> | --source <file.md|url> [--ensure-document]) --start-line <line> [--end-line <line>] --body <text> [--as-bot]", c.commentAddArgs, withDatabase(c.runComments), "document", "source", "ensure-document", "start-line", "end-line", "body", "as-bot")
	c.add(comment, "update <comment-id>"+target+" --body <text>", c.commentIDArgs, withDatabase(c.runComments), "document", "source", "body")
	c.add(comment, "delete <comment-id>"+target, c.commentIDArgs, withDatabase(c.runComments), "document", "source")
	c.add(comment, "resolve <comment-id>..."+target+" [--as-bot]", c.commentIDs, withDatabase(c.runComments), "document", "source", "as-bot")
	c.add(comment, "reopen <comment-id>..."+target, c.commentIDs, withDatabase(c.runComments), "document", "source")
	reply := c.group(comment, "reply")
	c.add(reply, "add"+target+" --comment <id> --body <text> [--as-bot] [--request-review]", c.replyArgs, withDatabase(c.runComments), "document", "source", "comment", "body", "as-bot", "request-review")
	c.add(reply, "update <reply-id>"+target+" --comment <id> --body <text>", c.replyArgs, withDatabase(c.runComments), "document", "source", "comment", "body")
	c.add(reply, "delete <reply-id>"+target+" --comment <id>", c.replyArgs, withDatabase(c.runComments), "document", "source", "comment")
	sync := c.group(root, "sync")
	c.add(sync, "list [--document <id>] [--service <name>] [--target <selector>]", c.syncArgs, withDatabase(c.runSync), "document", "service", "target")
	c.add(sync, "add --document <id> --service <name> --target <selector> [--destination <id>] --source-hash <hash> --destination-hash <hash>", c.syncArgs, withDatabase(c.runSync), "document", "service", "target", "destination", "source-hash", "destination-hash")
	c.add(sync, "update <record-id> --generation <generation> --source-hash <hash> --destination-hash <hash>", c.syncArgs, withDatabase(c.runSync), "generation", "source-hash", "destination-hash")
	c.add(sync, "delete <record-id> --generation <generation>", c.syncArgs, withDatabase(c.runSync), "generation")
	c.add(root, "update [--channel stable|nightly]", nil, c.runUpdate, "channel")
	return c
}

func Execute(ctx context.Context, args []string, out io.Writer, start Start) error {
	c := newCommandLine(start) //nolint:contextcheck // Cobra passes ctx to each RunE callback through ExecuteContext below.
	flags, err := c.normalizeArgs(args)
	if err != nil {
		return err
	}
	// Protect literal positional arguments from Cobra's command lookup. An
	// unknown root command must also retain Sadoku's own diagnostic (including
	// names such as "help" that Cobra would otherwise install automatically).
	cut := len(c.words)
	for i, w := range c.words {
		if w == "" || strings.HasPrefix(w, "-") {
			cut = i
			break
		}
	}
	if cut > 0 && !slices.ContainsFunc(c.root.Commands(), func(cmd *cobra.Command) bool { return cmd.Name() == c.words[0] }) {
		cut = 0
	}
	argv := append([]string{}, c.words[:cut]...)
	argv = append(argv, flags...)
	if cut < len(c.words) {
		argv = append(argv, "--")
		argv = append(argv, c.words[cut:]...)
	}
	c.root.SetArgs(argv)
	c.root.SetOut(out)
	// Cobra normally processes --help before Args. Sadoku reports malformed
	// invocations first, even when help is requested.
	var helpErr error
	c.root.SetHelpFunc(func(cmd *cobra.Command, _ []string) {
		if helpErr = cmd.ValidateArgs(cmd.Flags().Args()); helpErr == nil {
			_, helpErr = io.WriteString(out, Usage+"\n")
		}
	})
	if err := c.root.ExecuteContext(ctx); err != nil {
		return err
	}
	return helpErr
}

func (c *commandLine) runUpdate(cmd *cobra.Command, _ []string) error {
	return Update(cmd.Context(), c.value("channel"), cmd.OutOrStdout())
}
