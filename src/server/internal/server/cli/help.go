package cli

import (
	"fmt"
	"strings"

	"github.com/spf13/pflag"
)

var Usage = commandHelp()

func commandHelp() string {
	c := newCommandLine(nil)
	var b strings.Builder
	b.WriteString("Usage:\n")
	for _, cmd := range c.leaves {
		fmt.Fprintf(&b, "  %s %s\n", cmd.Parent().CommandPath(), cmd.Use)
	}
	b.WriteString("\nOptions:\n")
	c.flags.VisitAll(func(f *pflag.Flag) {
		if f.Usage == "" {
			return
		}
		name := "--" + f.Name
		if f.Shorthand != "" {
			name = "-" + f.Shorthand + ", " + name
		}
		fmt.Fprintf(&b, "  %-17s %s\n", name, f.Usage)
	})
	b.WriteString(`
Start defaults
  Example settings in your Sadoku config.toml
    [start]
    port = 4000
    no_open = true
  Explicit options override settings for one run. Use --no-open=false to open
  the browser when no_open is enabled.
`)
	return b.String()
}
