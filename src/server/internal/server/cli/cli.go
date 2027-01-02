package cli

import (
	"context"
	"io"
	"path/filepath"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/query"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/spf13/cobra"
	"github.com/spf13/pflag"
)

var Version = "0.0.0-dev"

const commandName = "sadoku"

func init() {
	// Use the same startup behavior when launched from Windows Explorer.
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
	flags      *pflag.FlagSet
	start      Start
	title      **string
	tags       *[]int64
	documentID int64
	ids        []int64
	sync       syncCommand
}
type runCommand = func(*cobra.Command, []string) error

type commandDatabase struct {
	repo    *repository.Repository
	queries *query.Query
}

type databaseCommand = func(*cobra.Command, []string, commandDatabase) error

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
		return run(cmd, args, commandDatabase{
			repo:    &repository.Repository{DB: database, Path: path},
			queries: query.New(database),
		})
	}
}

func group(parent *cobra.Command, use, short string) *cobra.Command {
	cmd := &cobra.Command{Use: use, Short: short, Args: cobra.NoArgs, RunE: func(cmd *cobra.Command, _ []string) error { return cmd.Help() }}
	parent.AddCommand(cmd)
	return cmd
}

func (c *commandLine) add(parent *cobra.Command, use, short string, validate cobra.PositionalArgs, run runCommand, flags ...string) *cobra.Command {
	cmd := &cobra.Command{Use: use, Short: short, RunE: run, ValidArgsFunction: cobra.NoFileCompletions, Args: func(cmd *cobra.Command, args []string) error {
		c.flags = cmd.Flags()
		return validate(cmd, args)
	}}
	for _, name := range flags {
		cmd.Flags().AddFlag(c.flags.Lookup(name))
		if name != "source" {
			registerFlagCompletion(cmd, name)
		}
	}
	parent.AddCommand(cmd)
	return cmd
}

func newCommandLine(start Start, flags *pflag.FlagSet) *cobra.Command {
	root := &cobra.Command{
		Use: commandName, Short: "Review Markdown documents and manage review comments.", Version: Version,
		SilenceErrors: true, SilenceUsage: true,
		Args: cobra.NoArgs, RunE: func(cmd *cobra.Command, _ []string) error { return cmd.Help() },
	}
	root.SetVersionTemplate("{{.Name}} {{.Version}}\n")
	root.Flags().BoolP("version", "v", false, "Show version")
	root.CompletionOptions.DisableDefaultCmd = true
	c := &commandLine{flags: flags, start: start}
	startCmd := c.add(root, "start <file.md|directory|url>", "Start the Markdown preview server", cobra.ExactArgs(1), c.runStart,
		"port", "host", "max-depth", "max-files", "no-open", "keep-alive", "no-sync", "trust-forwarded-prefix")
	startCmd.ValidArgsFunction = completeSource
	startCmd.Long = `Start the Markdown preview server.

Set defaults in the [start] section of config.toml. Explicit flags override
those settings for one run. Use --no-open=false to open the browser when
no_open is enabled.`
	root.AddCommand(&cobra.Command{
		Use: "start-container", Hidden: true, Args: cobra.NoArgs, RunE: c.runStartContainer,
	})
	document := group(root, "document", "Manage review documents")
	c.add(document, "add <file.md|url>", "Register a document", c.documentArgs(1), withDatabase(c.addDocument), "create", "title", "tags").ValidArgsFunction = completeSource
	c.add(document, "update <document-id>", "Update document attributes", c.documentUpdateArgs, withDatabase(c.updateDocument), "title", "tags")
	c.add(document, "inspect <document-id>", "Show document details", c.oneID("Document ID"), withDatabase(c.inspectDocument))
	c.add(document, "list", "List registered documents", cobra.NoArgs, withDatabase(listDocuments))
	tag := group(root, "tag", "Manage document tags")
	c.add(tag, "add", "Create a tag", c.tagAddArgs, withDatabase(c.runTag), "name")
	c.add(tag, "delete <tag-id>", "Delete a tag", c.tagDeleteArgs, withDatabase(c.runTag))
	c.add(tag, "list", "List tags", cobra.NoArgs, withDatabase(c.runTag))
	instruction := group(root, "instruction", "Read or change review instructions")
	c.add(instruction, "get", "Show review instructions", c.noteArgs(0), withDatabase(c.runInstruction), "global", "document", "source")
	c.add(instruction, "set", "Set review instructions", c.noteArgs(0), withDatabase(c.runInstruction), "global", "document", "source", "content")
	memory := group(root, "memory", "Manage document memories")
	c.add(memory, "list", "List document memories", c.noteArgs(0), withDatabase(c.runMemory), "document", "source")
	c.add(memory, "add", "Add a memory", c.noteArgs(0), withDatabase(c.runMemory), "document", "source", "content")
	c.add(memory, "update <memory-id>", "Update a memory", c.noteArgs(1), withDatabase(c.runMemory), "document", "source", "content")
	c.add(memory, "delete <memory-id>", "Delete a memory", c.noteArgs(1), withDatabase(c.runMemory), "document", "source")
	comment := group(root, "comment", "Manage review comments and replies")
	c.add(comment, "list", "List document comments", c.forDocument(cobra.NoArgs), withDatabase(c.runComments), "document", "source")
	c.add(comment, "add", "Add a comment on a line or range", c.forDocument(c.commentAddArgs), withDatabase(c.runComments), "document", "source", "ensure-document", "start-line", "end-line", "body", "as-bot")
	c.add(comment, "update <comment-id>", "Update a comment", c.forDocument(c.commentIDArgs), withDatabase(c.runComments), "document", "source", "body")
	c.add(comment, "delete <comment-id>", "Delete a comment", c.forDocument(c.commentIDArgs), withDatabase(c.runComments), "document", "source")
	c.add(comment, "resolve <comment-id>...", "Resolve comments", c.forDocument(c.commentIDs), withDatabase(c.runComments), "document", "source", "as-bot")
	c.add(comment, "reopen <comment-id>...", "Reopen comments", c.forDocument(c.commentIDs), withDatabase(c.runComments), "document", "source")
	reply := group(comment, "reply", "Manage comment replies")
	c.add(reply, "add", "Add a reply", c.forDocument(c.replyArgs(0)), withDatabase(c.runComments), "document", "source", "comment", "body", "as-bot", "request-review")
	c.add(reply, "update <reply-id>", "Update a reply", c.forDocument(c.replyArgs(1)), withDatabase(c.runComments), "document", "source", "comment", "body")
	c.add(reply, "delete <reply-id>", "Delete a reply", c.forDocument(c.replyArgs(1)), withDatabase(c.runComments), "document", "source", "comment")
	sync := group(root, "sync", "Manage document sync records")
	c.add(sync, "list", "List sync records", c.syncArgs, withDatabase(c.runSync), "document", "url")
	c.add(sync, "add", "Register a sync record", c.syncArgs, withDatabase(c.runSync), "document", "url", "source-hash", "destination-hash")
	c.add(sync, "update <record-id>", "Update sync fingerprints", c.syncArgs, withDatabase(c.runSync), "generation", "source-hash", "destination-hash")
	c.add(sync, "delete <record-id>", "Delete a sync record", c.syncArgs, withDatabase(c.runSync), "generation")
	c.add(root, "update", "Install the latest Sadoku release", cobra.NoArgs, c.runUpdate, "channel")
	addCompletionCommands(c, root)
	return root
}

func Execute(ctx context.Context, args []string, out io.Writer, start Start) error {
	flags := newFlags()
	if err := checkStringFlagValues(flags, args); err != nil {
		return err
	}
	root := newCommandLine(start, flags) //nolint:contextcheck // Cobra supplies ctx to callbacks through ExecuteContext.
	root.SetArgs(append([]string{}, args...))
	root.SetOut(out)
	return root.ExecuteContext(ctx)
}

func (c *commandLine) runUpdate(cmd *cobra.Command, _ []string) error {
	return Update(cmd.Context(), c.value("channel"), cmd.OutOrStdout())
}
