package cli

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"regexp"
	"strings"
	"unicode"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/spf13/cobra"
	"github.com/spf13/pflag"
)

var syncServiceName = regexp.MustCompile(`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`)

type syncCommand struct {
	action string
	record model.DocumentSync
}

func (c *commandLine) syncArgs(cmd *cobra.Command, args []string) error {
	values := map[string]string{}
	c.flags.Visit(func(f *pflag.Flag) {
		if f.Name != "help" {
			values[f.Name] = f.Value.String()
		}
	})
	var err error
	c.sync, err = parseSyncCommand(cmd.Name(), args, values)
	return err
}

func (c *commandLine) runSync(cmd *cobra.Command, _ []string, repo *repository.Repository) error {
	return executeSync(cmd.Context(), repo, c.sync, cmd.OutOrStdout())
}

func parseSyncCommand(action string, args []string, values map[string]string) (syncCommand, error) {
	command := syncCommand{action: action}
	record := &command.record
	switch command.action {
	case "list", "add":
		if len(args) != 0 {
			return command, invalidSyncArgs(action)
		}
		if document, present := values["document"]; present {
			id, err := number(document, "Document ID", 1)
			if err != nil {
				return command, err
			}
			record.DocumentID = id
		}
		record.Service, record.Target = values["service"], values["target"]
		if _, present := values["service"]; present && !syncServiceName.MatchString(record.Service) {
			return command, fmt.Errorf("Use a lowercase hyphenated sync service key.")
		}
		kind, identifier, _ := strings.Cut(record.Target, ":")
		if _, present := values["target"]; present && ((kind != "id" && kind != "new") || !validSyncID(identifier)) {
			return command, fmt.Errorf("Use an id:<destination-id> or new:<parent-key> sync target.")
		}
		if command.action == "add" {
			if record.DocumentID == 0 || record.Service == "" || record.Target == "" {
				return command, fmt.Errorf("sync add requires --document, --service, and --target.")
			}
			record.DestinationID = values["destination"]
			if _, present := values["destination"]; !present && kind == "id" {
				record.DestinationID = identifier
			}
			if !validSyncID(record.DestinationID) || (kind == "id" && identifier != record.DestinationID) {
				return command, fmt.Errorf("Supply a verified --destination ID that matches any id: target.")
			}
		}
	case "update", "delete":
		if len(args) != 1 {
			return command, invalidSyncArgs(action)
		}
		id, err := number(args[0], "Sync record ID", 1)
		if err != nil {
			return command, err
		}
		generation, err := number(values["generation"], "Generation", 1)
		if err != nil {
			return command, err
		}
		record.ID, record.Generation = id, generation
	default:
		return command, fmt.Errorf("Unknown sync command: %s.", command.action)
	}
	if command.action == "add" || command.action == "update" {
		record.SourceHash, record.DestinationHash = values["source-hash"], values["destination-hash"]
		if !validSyncDigest(record.SourceHash) || !validSyncDigest(record.DestinationHash) {
			return command, fmt.Errorf("Sync fingerprints must be lowercase SHA-256 digests.")
		}
	}
	return command, nil
}

func invalidSyncArgs(action string) error {
	return fmt.Errorf("Invalid sync %s arguments. See sadoku sync %s --help.", action, action)
}

func validSyncID(value string) bool {
	return value != "" && strings.TrimSpace(value) == value && strings.IndexFunc(value, unicode.IsControl) == -1
}

func validSyncDigest(value string) bool {
	if len(value) != sha256.Size*2 || value != strings.ToLower(value) {
		return false
	}
	_, err := hex.DecodeString(value)
	return err == nil
}

func executeSync(ctx context.Context, repo *repository.Repository, cmd syncCommand, out io.Writer) error {
	record := cmd.record
	var result any
	var err error
	switch cmd.action {
	case "list":
		result, err = repo.DocumentSyncs(ctx, model.DocumentSyncFilter{
			DocumentID: record.DocumentID, Service: record.Service, Target: record.Target,
		})
	case "add":
		result, err = repo.AddDocumentSync(ctx, record)
	case "update":
		result, err = repo.UpdateDocumentSync(ctx, record)
	case "delete":
		if err := repo.DeleteDocumentSync(ctx, record.ID, record.Generation); err != nil {
			return err
		}
		_, err := fmt.Fprintf(out, "Deleted sync record %d.\n", record.ID)
		return err
	}
	if err != nil {
		return err
	}
	return printJSON(out, result)
}
