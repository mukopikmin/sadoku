package cli

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"regexp"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/repository"
)

var syncServiceName = regexp.MustCompile(`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`)

type syncCommand struct {
	action          string
	key             model.DocumentSyncKey
	mappingID       int64
	generation      int64
	sourceHash      string
	destinationHash string
	token           string
	destinationID   string
	creationValue   string
	file            string
}

func parseSyncCommand(words []string) (syncCommand, error) {
	if len(words) < 2 {
		return syncCommand{}, usageError("Specify a sync command.")
	}
	c := syncCommand{action: words[1]}
	args := words[2:]
	validValue := func(value string) bool {
		return strings.TrimSpace(value) != "" && !strings.ContainsAny(value, "\r\n\x00")
	}
	validDigest := func(value string) bool {
		if len(value) != sha256.Size*2 || value != strings.ToLower(value) {
			return false
		}
		_, err := hex.DecodeString(value)
		return err == nil
	}
	invalid := usageError("Invalid sync %s arguments. See sadoku --help.", c.action)
	switch c.action {
	case "list":
		if len(args) > 1 {
			return c, invalid
		}
		if len(args) == 1 {
			id, err := number(args[0], "Document ID", 1)
			if err != nil {
				return c, err
			}
			c.key.DocumentID = id
		}
	case "lookup", "begin":
		if (c.action == "lookup" && len(args) != 3) ||
			(c.action == "begin" && (len(args) < 5 || len(args) > 6)) {
			return c, invalid
		}
		id, err := number(args[0], "Document ID", 1)
		if err != nil {
			return c, err
		}
		kind, identifier, _ := strings.Cut(args[2], ":")
		if !syncServiceName.MatchString(args[1]) || (kind != "id" && kind != "new") || !validValue(identifier) {
			return c, usageError("Use a lowercase hyphenated service key and an id:<destination-id> or new:<parent-key> target.")
		}
		c.key = model.DocumentSyncKey{DocumentID: id, Service: args[1], Target: args[2]}
		if c.action == "begin" {
			generation, err := number(args[3], "Generation", 0)
			if err != nil {
				return c, err
			}
			if !validDigest(args[4]) || (len(args) == 6 && !validDigest(args[5])) {
				return c, usageError("Sync fingerprints must be lowercase SHA-256 digests.")
			}
			c.generation, c.sourceHash = generation, args[4]
			if len(args) == 6 {
				c.destinationHash = args[5]
			}
		}
	case "forget":
		if len(args) != 3 || !validValue(args[2]) {
			return c, invalid
		}
		id, err := number(args[0], "Mapping ID", 1)
		if err != nil {
			return c, err
		}
		generation, err := number(args[1], "Generation", 1)
		if err != nil {
			return c, err
		}
		c.mappingID, c.generation, c.destinationID = id, generation, args[2]
	case "prepare-create", "record-create":
		if len(args) != 2 || !validValue(args[0]) || !validValue(args[1]) {
			return c, invalid
		}
		c.token, c.creationValue = args[0], args[1]
	case "bind", "finish", "cancel":
		if len(args) == 0 || !validValue(args[0]) {
			return c, invalid
		}
		c.token = args[0]
		switch c.action {
		case "bind":
			if len(args) < 2 || len(args) > 3 || !validValue(args[1]) {
				return c, invalid
			}
			c.destinationID = args[1]
			if len(args) == 3 {
				if !validDigest(args[2]) {
					return c, usageError("Sync fingerprints must be lowercase SHA-256 digests.")
				}
				c.destinationHash = args[2]
			}
		case "finish":
			if len(args) != 2 || !validDigest(args[1]) {
				return c, invalid
			}
			c.destinationHash = args[1]
		case "cancel":
			if len(args) != 1 {
				return c, invalid
			}
		}
	case "digest":
		if len(args) != 1 || args[0] == "" {
			return c, invalid
		}
		c.file = args[0]
	default:
		return c, usageError("Unknown sync command: %s.", c.action)
	}
	return c, nil
}

func printSyncDigest(out io.Writer, path string) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	digest := sha256.New()
	if _, err := io.Copy(digest, file); err != nil {
		return err
	}
	_, err = fmt.Fprintf(out, "%x\n", digest.Sum(nil))
	return err
}

func executeSync(ctx context.Context, repo *repository.Repository, cmd syncCommand, out io.Writer) error {
	if cmd.action == "list" {
		mappings, err := repo.DocumentSyncs(ctx, cmd.key.DocumentID)
		if err != nil {
			return commandError("sync", err)
		}
		return printJSON(out, mappings)
	}
	var result model.DocumentSyncResult
	var err error
	switch cmd.action {
	case "lookup":
		result, err = repo.LookupDocumentSync(ctx, cmd.key)
	case "begin":
		result, err = repo.BeginDocumentSync(ctx, cmd.key, cmd.generation, cmd.sourceHash, cmd.destinationHash)
	case "prepare-create":
		result, err = repo.PrepareDocumentSyncCreate(ctx, cmd.token, cmd.creationValue)
	case "record-create":
		result, err = repo.RecordDocumentSyncCreateOperation(ctx, cmd.token, cmd.creationValue)
	case "forget":
		err = repo.ForgetDocumentSync(ctx, cmd.mappingID, cmd.generation, cmd.destinationID)
		result.Status = "forgotten"
	case "bind":
		result, err = repo.BindDocumentSync(ctx, cmd.token, cmd.destinationID, cmd.destinationHash)
	case "finish":
		result, err = repo.FinishDocumentSync(ctx, cmd.token, cmd.destinationHash)
	case "cancel":
		err = repo.CancelDocumentSync(ctx, cmd.token)
		result.Status = "cancelled"
	}
	if err != nil {
		return commandError("sync", err)
	}
	return printJSON(out, result)
}
