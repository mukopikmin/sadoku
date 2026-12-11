package cli

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/spf13/cobra"
)

const maxSafeInteger = 1<<53 - 1

// JavaScript Number accepts integral decimal/exponent and hexadecimal spellings.
func cliInteger(value string) (int64, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0, nil
	}
	if len(value) > 2 && value[0] == '0' && strings.ContainsAny(value[1:2], "xXoObB") {
		n, err := strconv.ParseInt(value, 0, 64)
		return n, err
	}
	n, err := strconv.ParseFloat(value, 64)
	if err != nil || math.IsNaN(n) || math.IsInf(n, 0) || math.Trunc(n) != n || n >= math.Exp2(63) || n < 0 {
		return 0, fmt.Errorf("invalid integer")
	}
	return int64(n), nil
}

func number(value, name string, min int64) (int64, error) {
	n, err := cliInteger(value)
	if err != nil || n < min || n > maxSafeInteger {
		return 0, fmt.Errorf("%s must be an integer >= %d", name, min)
	}
	return n, nil
}

func positive(value, name string) (int64, error) {
	n, err := cliInteger(value)
	if err != nil || n < 1 {
		return 0, usageError("%s must be a positive integer.", name)
	}
	return n, nil
}

func invalidGroup(cmd *cobra.Command) error {
	return usageError("Invalid %s command.", strings.TrimPrefix(cmd.CommandPath(), "sadoku "))
}

func arity(n int) cobra.PositionalArgs {
	return func(cmd *cobra.Command, args []string) error {
		if len(args) != n {
			return invalidGroup(cmd.Parent())
		}
		return nil
	}
}

func (c *commandLine) parseID(value, name string) error {
	id, err := positive(value, name)
	if err == nil {
		c.ids = append(c.ids, id)
	}
	return err
}

func (c *commandLine) oneID(name string) cobra.PositionalArgs {
	return func(cmd *cobra.Command, args []string) error {
		if err := arity(1)(cmd, args); err != nil {
			return err
		}
		return c.parseID(args[0], name)
	}
}

func (c *commandLine) documentUpdateArgs(cmd *cobra.Command, args []string) error {
	if err := arity(1)(cmd, args); err != nil {
		return err
	}
	id, err := number(args[0], "Document ID", 1)
	if err != nil {
		return usageError("Document ID must be a positive safe integer.")
	}
	c.ids = []int64{id}
	if !c.has("title") && !c.has("tags") {
		return usageError("document update requires --title or --tags.")
	}
	return nil
}

func (c *commandLine) tagAddArgs(cmd *cobra.Command, args []string) error {
	if len(args) != 0 && c.has("name") {
		return usageError("--name is only accepted by tag add.")
	}
	if err := arity(0)(cmd, args); err != nil {
		return err
	}
	if !c.has("name") {
		return usageError("--name is required.")
	}
	return nil
}

func (c *commandLine) tagDeleteArgs(cmd *cobra.Command, args []string) error {
	if err := c.oneID("Tag ID")(cmd, args); err != nil {
		return err
	}
	if c.ids[0] > maxSafeInteger {
		return usageError("Tag ID must be a positive safe integer.")
	}
	return nil
}

func (c *commandLine) noteArgs(cmd *cobra.Command, args []string) error {
	n := 0
	if cmd.Name() == "update" || cmd.Name() == "delete" {
		n = 1
	}
	if len(args) != n {
		if cmd.Parent().Name() == "instruction" {
			return usageError("instruction commands accept no instruction ID or extra arguments.")
		}
		return invalidGroup(cmd.Parent())
	}
	if cmd.LocalNonPersistentFlags().Lookup("content") != nil {
		if !c.has("content") {
			return usageError("--content is required.")
		}
		if cmd.Name() == "set" && c.value("content") != "" && model.ValidateNoteContent(c.value("content")) != nil {
			return usageError("Instruction content must not contain only whitespace. Use --content \"\" to clear it.")
		}
	} else if c.has("content") {
		return usageError("%s %s does not accept --content.", cmd.Parent().Name(), cmd.Name())
	}
	if n == 1 {
		return c.parseID(args[0], "Memory ID")
	}
	return nil
}

func (c *commandLine) requireBody() error {
	if c.value("body") == "" {
		return usageError("--body is required.")
	}
	return nil
}

func (c *commandLine) commentAddArgs(cmd *cobra.Command, args []string) error {
	if err := arity(0)(cmd, args); err != nil {
		return err
	}
	if err := c.requireBody(); err != nil {
		return err
	}
	if !c.has("start-line") {
		return usageError("--start-line is required.")
	}
	start, err := positive(c.value("start-line"), "Comment start line")
	if err != nil {
		return err
	}
	if c.has("end-line") {
		end, err := positive(c.value("end-line"), "Comment end line")
		if err != nil {
			return err
		}
		if end < start {
			return usageError("Comment end line must not precede the start line.")
		}
	}
	if c.on("ensure-document") && c.value("source") == "" {
		return usageError("--ensure-document requires --source.")
	}
	return nil
}

func (c *commandLine) commentIDArgs(cmd *cobra.Command, args []string) error {
	if len(args) != 1 {
		return usageError("comment %s requires one comment ID.", cmd.Name())
	}
	if cmd.Name() == "update" {
		if err := c.requireBody(); err != nil {
			return err
		}
	}
	return c.parseID(args[0], "Comment ID")
}

func (c *commandLine) commentIDs(cmd *cobra.Command, args []string) error {
	if len(args) == 0 {
		return usageError("comment %s requires at least one comment ID.", cmd.Name())
	}
	for _, arg := range args {
		if err := c.parseID(arg, "Comment ID"); err != nil {
			return err
		}
	}
	return nil
}

func (c *commandLine) replyArgs(cmd *cobra.Command, args []string) error {
	if cmd.Name() == "add" {
		if err := arity(0)(cmd, args); err != nil {
			return err
		}
	} else if err := c.oneID("Reply ID")(cmd, args); err != nil {
		return err
	}
	if cmd.Name() != "delete" {
		if err := c.requireBody(); err != nil {
			return err
		}
	}
	if cmd.Name() == "add" && c.on("request-review") && !c.on("as-bot") {
		return usageError("--request-review requires --as-bot.")
	}
	return nil
}

// Keep the cross-command diagnostics in their historical order. Validate
// before showing help or opening the database, including on incomplete paths.
func (c *commandLine) validateScope(cmd *cobra.Command, args []string) error {
	local := cmd.LocalNonPersistentFlags()
	words := c.words
	family := ""
	if len(words) > 0 {
		family = words[0]
	}
	if family != "sync" {
		for _, name := range syncValueOptions {
			if c.has(name) {
				return usageError("Sync options are only accepted by sync commands.")
			}
		}
	}
	if c.on("global") && family != "instruction" {
		return usageError("--global is only accepted by instruction commands.")
	}
	if c.on("create") && local.Lookup("create") == nil {
		return usageError("--create is only accepted by document add.")
	}
	if (c.has("title") || c.has("tags")) && local.Lookup("title") == nil {
		return usageError("--title and --tags are only accepted by document add/update.")
	}
	var err error
	if c.title, c.tags, err = c.documentAttributes(); err != nil {
		return err
	}
	if c.has("max-depth") {
		n, err := cliInteger(c.value("max-depth"))
		if err != nil || n < 0 {
			return usageError("--max-depth must be a non-negative integer.")
		}
	}
	if c.has("max-files") {
		if _, err := positive(c.value("max-files"), "--max-files"); err != nil {
			return err
		}
	}
	port := int64(config.DefaultStartPort)
	if c.has("port") {
		port, err = positive(c.value("port"), "Port")
		if err != nil {
			return err
		}
	}
	if port > 65535 {
		return usageError("Invalid port: %d", port)
	}
	commentOptions := c.has("body") || c.has("comment") || c.has("start-line") || c.has("end-line") || c.on("as-bot") || c.on("ensure-document") || c.on("request-review")
	target := c.has("document") || c.has("source")
	content, channel := c.has("content"), c.has("channel")
	if c.has("name") && family != "tag" {
		return usageError("--name is only accepted by tag add.")
	}
	preview := (c.has("host") && c.value("host") != config.DefaultStartHost) || port != config.DefaultStartPort || c.on("no-open") || c.on("keep-alive") || c.on("no-sync") || c.on("trust-forwarded-prefix") || c.has("max-depth") || c.has("max-files")
	switch {
	case len(words) == 0 || family == "start":
		if commentOptions || target || content || channel {
			return usageError("Preview commands do not accept document, comment, or update options.")
		}
		if len(args) > 1 {
			return usageError("Only one preview source is accepted.")
		}
		return nil
	case family == "update":
		if len(args) != 0 {
			return usageError("update does not accept positional arguments.")
		}
		if commentOptions || target || content || preview {
			return usageError("update does not accept preview, document, or comment options.")
		}
		if channel && c.value("channel") != "stable" && c.value("channel") != "nightly" {
			return usageError("Invalid update channel: %s.", c.value("channel"))
		}
		return nil
	case preview:
		return usageError("This command does not accept preview options.")
	}
	switch family {
	case "sync":
		for _, name := range []string{"global", "create", "as-bot", "ensure-document", "request-review", "no-open", "keep-alive", "no-sync", "trust-forwarded-prefix"} {
			if c.has(name) {
				return usageError("Sync commands do not accept other command flags.")
			}
		}
		if c.on("help") || c.on("version") {
			return nil
		}
		if cmd == cmd.Root() {
			return usageError("Specify a sync command.")
		}
		if cmd.HasSubCommands() {
			if len(args) == 0 {
				return usageError("Specify a sync command.")
			}
			return usageError("Unknown sync command: %s.", args[0])
		}
	case "tag":
		if commentOptions || target || content || channel {
			return usageError("tag commands do not accept document, comment, content, or update options.")
		}
		if c.has("name") && local.Lookup("name") == nil {
			return usageError("--name is only accepted by tag add.")
		}
	case "document":
		if len(words) > 1 && words[1] == "tag" {
			return usageError("Invalid document command.")
		}
		if commentOptions || target || content || channel {
			return usageError("document commands do not accept comment or update options.")
		}
	case "instruction", "memory", "comment":
		if family == "instruction" && cmd.HasSubCommands() {
			return invalidGroup(cmd)
		}
		if channel {
			return usageError("--channel is only accepted by update.")
		}
		if family == "comment" && content {
			return usageError("--content is only accepted by instruction commands.")
		}
		if family != "comment" && commentOptions {
			return usageError("%s commands do not accept comment options or --ensure-document.", family)
		}
		if c.on("global") {
			if target {
				return usageError("Specify exactly one of --global, --document, or --source.")
			}
		} else {
			if c.has("document") {
				if c.documentID, err = positive(c.value("document"), "Document ID"); err != nil {
					return err
				}
			}
			if c.has("document") == c.has("source") {
				return usageError("Specify exactly one of --document or --source.")
			}
		}
		if c.has("comment") {
			if _, err := positive(c.value("comment"), "Comment ID"); err != nil {
				return err
			}
		}
		if c.on("ensure-document") && local.Lookup("ensure-document") == nil {
			return usageError("--ensure-document is only accepted by comment add.")
		}
		if len(words) >= 2 && family == "comment" && words[1] == "reply" && !c.has("comment") {
			return usageError("--comment is required.")
		}
	default:
		if cmd == c.root {
			return usageError("Invalid command: %s", family)
		}
	}
	if cmd.HasSubCommands() {
		return invalidGroup(cmd)
	}
	return nil
}
