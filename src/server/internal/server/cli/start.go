package cli

import (
	"fmt"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/spf13/cobra"
)

func (c *commandLine) runStart(cmd *cobra.Command, args []string) error {
	settings, defaults, err := config.ReadForStart()
	if err != nil {
		return err
	}

	options := StartOptions{
		Source:               args[0],
		Host:                 defaults.Host,
		Port:                 defaults.Port,
		Open:                 !defaults.NoOpen,
		KeepAlive:            defaults.KeepAlive,
		NoSync:               defaults.NoSync,
		TrustForwardedPrefix: defaults.TrustForwardedPrefix,
	}
	if host := c.value("host"); host != "" {
		options.Host = host
	}
	if c.has("port") {
		n, err := positive(c.value("port"), "Port")
		if err != nil {
			return err
		}
		if n > 65535 {
			return fmt.Errorf("Invalid port: %d", n)
		}
		options.Port = int(n)
	}
	if c.has("no-open") {
		options.Open = !c.on("no-open")
	}
	if c.has("keep-alive") {
		options.KeepAlive = c.on("keep-alive")
	}
	if c.has("no-sync") {
		options.NoSync = c.on("no-sync")
	}
	if c.has("trust-forwarded-prefix") {
		options.TrustForwardedPrefix = c.on("trust-forwarded-prefix")
	}
	if c.has("max-depth") {
		depth := c.value("max-depth")
		value, err := number(depth, "max-depth", 0)
		if err != nil {
			return err
		}
		limit := int(value)
		options.MaxDepth = &limit
	}
	if c.has("max-files") {
		files := c.value("max-files")
		value, err := number(files, "max-files", 1)
		if err != nil {
			return err
		}
		limit := int(value)
		options.MaxFiles = &limit
	}
	return c.start(cmd.Context(), options, settings)
}
