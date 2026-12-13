package cli

import (
	"fmt"
	"strings"

	"github.com/spf13/pflag"
)

// Define shared flag metadata once per invocation. Each command registers only its own flags.
func newFlags() *pflag.FlagSet {
	f := pflag.NewFlagSet("sadoku", pflag.ContinueOnError)
	f.Bool("create", false, "Create a new local Markdown file and register it (document add only).")
	f.String("title", "", "Display title (document add/update); empty clears it.")
	f.String("tags", "", "Complete comma-separated tag IDs (document add/update); empty clears all tags.")
	f.String("name", "", "Tag name (tag add only).")
	f.Bool("global", false, "Apply to all documents in this database (instruction commands only).")
	f.String("document", "", "Existing document ID.")
	f.String("source", "", "Existing Markdown file or URL.")
	f.Bool("ensure-document", false, "Register --source when it is not in the database (comment add only).")
	f.String("comment", "", "Parent comment ID for reply operations.")
	f.String("start-line", "", "First commented line.")
	f.String("end-line", "", "Last commented line. Defaults to --start-line.")
	f.String("body", "", "Comment or reply body.")
	f.String("content", "", "Instruction or memory content.")
	f.Bool("as-bot", false, "Attribute supported comment actions to a bot.")
	f.Bool("request-review", false, "Request review in a bot reply (requires --as-bot).")
	f.StringP("port", "p", "", "Starting preview port. Defaults to 3334.")
	f.String("host", "", "Preview host. Defaults to 127.0.0.1.")
	f.Bool("no-open", false, "Do not open the preview automatically.")
	f.Bool("keep-alive", false, "Keep the server running after the browser tab closes.")
	f.Bool("no-sync", false, "Disable automatic external updates; keep running until Ctrl+C. Comments are still saved.")
	f.Bool("trust-forwarded-prefix", false, "Accept X-Forwarded-Prefix from a trusted reverse proxy.")
	f.String("max-depth", "", "Maximum directory depth to scan. Defaults to 2 (0 scans only the root).")
	f.String("max-files", "", "Maximum number of Markdown files to load. Defaults to 20.")
	f.String("channel", "", "Update channel (stable or nightly).")
	f.String("service", "", "Sync service key")
	f.String("target", "", "Sync target (id:<destination-id> or new:<parent-key>)")
	f.String("destination", "", "Verified destination ID")
	f.String("source-hash", "", "Source SHA-256 fingerprint")
	f.String("destination-hash", "", "Destination SHA-256 fingerprint")
	f.String("generation", "", "Expected sync record generation")
	return f
}

// A separate value must not look like a flag. Without this check, pflag
// consumes "--help" as text in "instruction set --global --content --help".
func checkStringFlagValues(flags *pflag.FlagSet, args []string) error {
	for i := 0; i+1 < len(args); i++ {
		arg := args[i]
		if arg == "--" {
			break
		}
		name, long := strings.CutPrefix(arg, "--")
		if !long || strings.Contains(name, "=") {
			continue
		}
		flag := flags.Lookup(name)
		if flag == nil || flag.Value.Type() != "string" {
			continue
		}
		if strings.HasPrefix(args[i+1], "-") {
			return fmt.Errorf("%s needs a value. Use %s=value for values starting with a dash", arg, arg)
		}
		i++
	}
	return nil
}

func (c *commandLine) value(name string) string {
	if f := c.flags.Lookup(name); f != nil {
		return f.Value.String()
	}
	return ""
}

func (c *commandLine) on(name string) bool { return c.value(name) == "true" }

func (c *commandLine) has(name string) bool { return c.flags.Changed(name) }
