package cli

import (
	"fmt"
	"os"
	"path/filepath"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/spf13/cobra"
)

const previewRootEnv = "SADOKU_PREVIEW_ROOT"

func validateStartSource(cmd *cobra.Command, args []string) error {
	if len(args) == 0 && os.Getenv(previewRootEnv) != "" {
		return nil
	}
	return cobra.ExactArgs(1)(cmd, args)
}

func (c *commandLine) runStart(cmd *cobra.Command, args []string) error {
	settings, defaults, err := config.ReadForStart()
	if err != nil {
		return err
	}

	options := StartOptions{
		Host:                 defaults.Host,
		Port:                 defaults.Port,
		Open:                 !defaults.NoOpen,
		KeepAlive:            defaults.KeepAlive,
		NoSync:               defaults.NoSync,
		TrustForwardedPrefix: defaults.TrustForwardedPrefix,
	}
	var port string
	if len(args) == 0 {
		options.Source = os.Getenv("SADOKU_SOURCE")
		if options.Source == "" {
			root := os.Getenv(previewRootEnv)
			options.Source = filepath.Join(root, "documents")
			options.CommentsDirectory = filepath.Join(root, "comments")
		}
		port = os.Getenv("PORT")
		if port == "" {
			port = "8080"
		}
		switch os.Getenv("SADOKU_TRUST_FORWARDED_PREFIX") {
		case "true":
			options.TrustForwardedPrefix = true
		case "", "false":
		default:
			return fmt.Errorf("SADOKU_TRUST_FORWARDED_PREFIX must be true or false")
		}
	} else {
		options.Source = args[0]
	}
	if host := c.value("host"); host != "" {
		options.Host = host
	}
	if hasPortFlag := c.has("port"); hasPortFlag || port != "" {
		if hasPortFlag {
			port = c.value("port")
		}
		n, err := positive(port, "Port")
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
