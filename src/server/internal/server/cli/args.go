package cli

import (
	"fmt"
	"math"
	"strconv"
	"strings"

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
		return 0, fmt.Errorf("%s must be a positive integer.", name)
	}
	return n, nil
}

func (c *commandLine) documentArgs(count int) cobra.PositionalArgs {
	return func(cmd *cobra.Command, args []string) error {
		if err := cobra.ExactArgs(count)(cmd, args); err != nil {
			return err
		}
		var err error
		c.title, c.tags, err = c.documentAttributes()
		return err
	}
}

func (c *commandLine) forDocument(validate cobra.PositionalArgs) cobra.PositionalArgs {
	return func(cmd *cobra.Command, args []string) error {
		if err := c.documentTarget(); err != nil {
			return err
		}
		return validate(cmd, args)
	}
}

func (c *commandLine) documentTarget() error {
	document, source := c.has("document"), c.has("source")
	if c.on("global") {
		if document || source {
			return fmt.Errorf("Specify exactly one of --global, --document, or --source.")
		}
		return nil
	}
	if document == source {
		if c.flags.Lookup("global") != nil {
			return fmt.Errorf("Specify exactly one of --global, --document, or --source.")
		}
		return fmt.Errorf("Specify exactly one of --document or --source.")
	}
	if document {
		id, err := positive(c.value("document"), "Document ID")
		if err != nil {
			return err
		}
		c.documentID = id
	}
	return nil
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
		if err := cobra.ExactArgs(1)(cmd, args); err != nil {
			return err
		}
		return c.parseID(args[0], name)
	}
}

func (c *commandLine) documentUpdateArgs(cmd *cobra.Command, args []string) error {
	if err := c.documentArgs(1)(cmd, args); err != nil {
		return err
	}
	id, err := number(args[0], "Document ID", 1)
	if err != nil {
		return fmt.Errorf("Document ID must be a positive safe integer.")
	}
	c.ids = []int64{id}
	if !c.has("title") && !c.has("tags") {
		return fmt.Errorf("document update requires --title or --tags.")
	}
	return nil
}

func (c *commandLine) tagAddArgs(cmd *cobra.Command, args []string) error {
	if err := cobra.ExactArgs(0)(cmd, args); err != nil {
		return err
	}
	if !c.has("name") {
		return fmt.Errorf("--name is required.")
	}
	return nil
}

func (c *commandLine) tagDeleteArgs(cmd *cobra.Command, args []string) error {
	if err := c.oneID("Tag ID")(cmd, args); err != nil {
		return err
	}
	if c.ids[0] > maxSafeInteger {
		return fmt.Errorf("Tag ID must be a positive safe integer.")
	}
	return nil
}

func (c *commandLine) noteArgs(count int) cobra.PositionalArgs {
	return c.forDocument(func(cmd *cobra.Command, args []string) error {
		if err := cobra.ExactArgs(count)(cmd, args); err != nil {
			return err
		}
		if c.flags.Lookup("content") != nil {
			if !c.has("content") {
				return fmt.Errorf("--content is required.")
			}
			if cmd.Name() == "set" && c.value("content") != "" && model.ValidateNoteContent(c.value("content")) != nil {
				return fmt.Errorf("Instruction content must not contain only whitespace. Use --content \"\" to clear it.")
			}
		}
		if count == 1 {
			return c.parseID(args[0], "Memory ID")
		}
		return nil
	})
}

func (c *commandLine) requireBody() error {
	if c.value("body") == "" {
		return fmt.Errorf("--body is required.")
	}
	return nil
}

func (c *commandLine) commentAddArgs(cmd *cobra.Command, args []string) error {
	if err := cobra.ExactArgs(0)(cmd, args); err != nil {
		return err
	}
	if err := c.requireBody(); err != nil {
		return err
	}
	if !c.has("start-line") {
		return fmt.Errorf("--start-line is required.")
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
			return fmt.Errorf("Comment end line must not precede the start line.")
		}
	}
	if c.on("ensure-document") && c.value("source") == "" {
		return fmt.Errorf("--ensure-document requires --source.")
	}
	return nil
}

func (c *commandLine) commentIDArgs(cmd *cobra.Command, args []string) error {
	if len(args) != 1 {
		return fmt.Errorf("comment %s requires one comment ID.", cmd.Name())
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
		return fmt.Errorf("comment %s requires at least one comment ID.", cmd.Name())
	}
	for _, arg := range args {
		if err := c.parseID(arg, "Comment ID"); err != nil {
			return err
		}
	}
	return nil
}

func (c *commandLine) replyArgs(count int) cobra.PositionalArgs {
	return func(cmd *cobra.Command, args []string) error {
		if err := cobra.ExactArgs(count)(cmd, args); err != nil {
			return err
		}
		if _, err := positive(c.value("comment"), "Comment ID"); err != nil {
			return err
		}
		if count == 1 {
			if err := c.parseID(args[0], "Reply ID"); err != nil {
				return err
			}
		}
		if c.flags.Lookup("body") != nil {
			if err := c.requireBody(); err != nil {
				return err
			}
		}
		if c.on("request-review") && !c.on("as-bot") {
			return fmt.Errorf("--request-review requires --as-bot.")
		}
		return nil
	}
}
