# One-way sync records

Use a Sadoku binary with `sadoku sync list`, `add`, `update`, and `delete`.
Use the same configured Sadoku database on later runs.

## Identify the source and destination

- `DOC_ID` is the registered local document ID. Find it with
  `sadoku document list` or register the existing file with
  `sadoku document add <markdown-path>`. Recheck the list after an
  already-registered error.
- `URL` is the stable HTTP or HTTPS URL for the document itself. Use the URL
  returned by the provider or a user-supplied URL verified to address the same
  document. Prefer the provider's canonical URL when resolving aliases, and
  reuse it on later runs. Keep temporary links and URLs containing credentials
  out of sync records.
- Before writing to or recording a known, created, or recovered document, run
  `sadoku sync list --url "$URL"` without a document filter. Stop if another
  source owns that URL. A matching record for this source is its baseline.
  `sadoku sync list --document DOC_ID` shows its recorded destinations. The
  list always returns a JSON array.

## Hash and save a verified result

Hash the bytes read directly from the source file for this run. For the
destination, hash the complete managed body returned by the service. Prefer
the service guidance's normalization when provided. Otherwise use a stable
representation that preserves text, formatting and references and excludes
volatile metadata. Use the same representation for the live body, the planned
conversion, and later runs. Use lowercase SHA-256, for example `sha256sum` or
`shasum -a 256`. In PowerShell, use `Get-FileHash -Algorithm SHA256` and
lowercase the hex value.

After verifying the result, save it with the appropriate command:

```text
sadoku sync add --document DOC_ID --url "$URL" --source-hash SOURCE_HASH --destination-hash DESTINATION_HASH
sadoku sync update RECORD_ID --generation GENERATION --source-hash SOURCE_HASH --destination-hash DESTINATION_HASH
```

For `update`, use the `id` and `generation` from the record read before the
operation. If the record changed, list it again and verify the live destination
before deciding whether to save or write. A rejected record leaves the remote
write as it was.

## Remove a record

When asked to detach a destination, list its current record and run
`sadoku sync delete RECORD_ID --generation GENERATION`. This removes its
local association and fingerprints. Treat a failed read as a reason to check
the destination before deciding whether to detach.
