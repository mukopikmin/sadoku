package cli

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"regexp"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
)

var syncServiceName = regexp.MustCompile(`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`)

type syncCommand struct {
	action string
	record model.DocumentSync
}

func parseSyncCommand(words []string) (syncCommand, error) {
	if len(words) < 2 {
		return syncCommand{}, usageError("Specify a sync command.")
	}
	command := syncCommand{action: words[1]}
	args := words[2:]
	record := &command.record
	invalid := usageError("Invalid sync %s arguments. See sadoku --help.", command.action)
	switch command.action {
	case "list":
		if len(args) > 1 {
			return command, invalid
		}
		if len(args) == 1 {
			id, err := number(args[0], "Document ID", 1)
			if err != nil {
				return command, err
			}
			record.DocumentID = id
		}
	case "lookup", "record":
		if (command.action == "lookup" && len(args) != 3) ||
			(command.action == "record" && len(args) != 6 && len(args) != 8) {
			return command, invalid
		}
		id, err := number(args[0], "Document ID", 1)
		if err != nil {
			return command, err
		}
		kind, destination, _ := strings.Cut(args[2], ":")
		if !syncServiceName.MatchString(args[1]) || (kind != "id" && kind != "new") || !validSyncID(destination) {
			return command, usageError("Use a lowercase hyphenated service key and an id:<destination-id> or new:<parent-key> target.")
		}
		record.DocumentID, record.Service, record.Target = id, args[1], args[2]
		if command.action == "record" {
			if !validSyncID(args[3]) || (kind == "id" && destination != args[3]) {
				return command, usageError("Use the verified destination ID. It must match an id: target.")
			}
			if !validSyncDigest(args[4]) || !validSyncDigest(args[5]) {
				return command, usageError("Sync fingerprints must be lowercase SHA-256 digests.")
			}
			record.DestinationID, record.SourceHash, record.DestinationHash = args[3], args[4], args[5]
			if len(args) == 8 {
				versionErr := parseSyncVersion(record, args[6], args[7])
				return command, versionErr
			}
		}
	case "forget":
		if len(args) != 3 || !validSyncID(args[2]) {
			return command, invalid
		}
		record.DestinationID = args[2]
		err := parseSyncVersion(record, args[0], args[1])
		return command, err
	default:
		return command, usageError("Unknown sync command: %s.", command.action)
	}
	return command, nil
}

func parseSyncVersion(record *model.DocumentSync, mappingID, generation string) error {
	id, err := number(mappingID, "Mapping ID", 1)
	if err != nil {
		return err
	}
	version, err := number(generation, "Generation", 1)
	if err != nil {
		return err
	}
	record.ID, record.Generation = id, version
	return nil
}

func validSyncID(value string) bool {
	return strings.TrimSpace(value) != "" && !strings.ContainsAny(value, "\r\n\x00")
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
		result, err = repo.DocumentSyncs(ctx, record.DocumentID)
	case "lookup":
		result, err = repo.LookupDocumentSync(ctx, model.DocumentSyncKey{
			DocumentID: record.DocumentID, Service: record.Service, Target: record.Target,
		})
	case "record":
		result, err = repo.RecordDocumentSync(ctx, record)
	case "forget":
		err = repo.ForgetDocumentSync(ctx, record.ID, record.Generation, record.DestinationID)
		result = map[string]string{"status": "forgotten"}
	}
	if err != nil {
		return commandError("sync", err)
	}
	return printJSON(out, result)
}
