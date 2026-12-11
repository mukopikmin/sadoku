package cli

import (
	"strings"

	"github.com/spf13/pflag"
)

// Flags can precede command names in the published CLI syntax. The flag set
// is per invocation so repeated Execute calls never inherit changed values.
func newFlags() *pflag.FlagSet {
	f := pflag.NewFlagSet("sadoku", pflag.ContinueOnError)
	f.SortFlags = false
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
	f.Bool("no-sync", false, "Disable automatic external updates; keep running until Ctrl+C.\n                    Comments are still saved.")
	f.Bool("trust-forwarded-prefix", false, "Accept X-Forwarded-Prefix from a trusted reverse proxy.")
	f.String("max-depth", "", "Maximum directory depth to scan. Defaults to 2 (0 scans only the root).")
	f.String("max-files", "", "Maximum number of Markdown files to load. Defaults to 20.")
	f.String("channel", "", "Update channel.")
	f.BoolP("version", "v", false, "Show version.")
	f.BoolP("help", "h", false, "Show this help message.")
	for _, name := range syncValueOptions {
		f.String(name, "", "")
	}
	return f
}

func (c *commandLine) value(name string) string { return c.flags.Lookup(name).Value.String() }

func (c *commandLine) on(name string) bool { return c.value(name) == "true" }

func (c *commandLine) has(name string) bool { return c.flags.Changed(name) }

// option returns the flag that can consume the next word. In a shorthand
// cluster only the last boolean, or the first value-taking flag, can do so.
// The original spelling stays intact for pflag to parse (e.g. -hv or -p3334).
func (c *commandLine) option(arg string) (flag *pflag.Flag, spelling string, attached bool, err error) {
	if name, long := strings.CutPrefix(arg, "--"); long {
		name, _, attached = strings.Cut(name, "=")
		if flag = c.flags.Lookup(name); flag != nil {
			return flag, arg, attached, nil
		}
	} else {
		for i := 1; i < len(arg); i++ {
			flag = c.flags.ShorthandLookup(arg[i : i+1])
			if flag == nil {
				return nil, "", false, usageError("Unknown option: -%c", arg[i])
			}
			if flag.NoOptDefVal == "" {
				// pflag treats the equals sign in "-p=" as the literal port.
				if arg[i+1:] == "=" {
					return flag, arg[:i+1], false, nil
				}
				return flag, arg, i+1 < len(arg), nil
			}
			if i+1 == len(arg) || arg[i+1] == '=' {
				// An assignment on a legacy short boolean was ignored.
				return flag, arg[:i+1], false, nil
			}
		}
	}
	return nil, "", false, usageError("Unknown option: %s", arg)
}

// Keep the few forms that differ from pflag's grammar: separated boolean
// values, absent string values before another flag, and explicit empty values.
func (c *commandLine) normalizeArgs(args []string) ([]string, error) {
	normalized := make([]string, 0, len(args))
	missingContent := false
	assignedNoOpen := ""
	for i := 0; i < len(args); i++ {
		arg := args[i]
		if arg == "--" {
			c.words = append(c.words, args[i+1:]...)
			break
		}
		if !strings.HasPrefix(arg, "-") {
			c.words = append(c.words, arg)
			continue
		}
		f, spelling, attached, err := c.option(arg)
		if err != nil {
			return nil, err
		}
		next := ""
		if i+1 < len(args) {
			next = args[i+1]
		}
		if f.NoOptDefVal != "" {
			if attached {
				_, value, _ := strings.Cut(arg, "=")
				if f.Name == "no-open" {
					if value != "true" && value != "false" {
						return nil, usageError("Unknown option: %s", arg)
					}
					if assignedNoOpen == "" {
						assignedNoOpen = arg
					}
				}
				if value != "false" {
					spelling = "--" + f.Name + "=true"
				}
			} else if next == "true" || next == "false" {
				spelling += "=" + next
				i++
			}
		} else {
			acceptsEmpty := f.Name == "content" || f.Name == "title" || f.Name == "tags"
			// A short attached empty assignment must consume no following word.
			shortEmpty := spelling != arg
			separate := !attached && !shortEmpty && i+1 < len(args) && !strings.HasPrefix(next, "-") && (next != "" || acceptsEmpty)
			missing := !attached && !shortEmpty && !separate
			if missing && (f.Name == "title" || f.Name == "tags") {
				return nil, usageError("--%s requires a value. Pass an empty string to clear it.", f.Name)
			}
			if f.Name == "content" {
				missingContent = missing
			}
			if separate || missing || shortEmpty {
				if separate {
					i++
				} else {
					next = ""
				}
				if next == "" && !strings.HasPrefix(spelling, "--") {
					normalized = append(normalized, spelling, "")
				} else {
					normalized = append(normalized, spelling+"="+next)
				}
				continue
			}
		}
		normalized = append(normalized, spelling)
	}
	words := c.words
	if assignedNoOpen != "" && (len(words) == 0 || words[0] != "start") {
		return nil, usageError("Unknown option: %s", assignedNoOpen)
	}
	if missingContent && len(words) >= 2 && words[0] == "instruction" && words[1] == "set" {
		return nil, usageError("--content requires a value. Pass --content \"\" to clear the instruction.")
	}
	return normalized, nil
}
