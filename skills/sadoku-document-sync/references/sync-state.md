# One-way sync records

Use the same configured Sadoku database on later runs.

## Check readiness before a remote write

- Check that `sadoku sync list --help` and `sadoku sync add --help` include
  `--url`. Report a missing option before any remote write.
- `DOC_ID` is the registered local document ID. Find it with
  `sadoku document list`. For a sync write, register the existing file with
  `sadoku document add <markdown-path>` if needed. Recheck the list after an
  already-registered error.
- Run `sadoku sync list --document DOC_ID` and check that it returns a JSON
  array. Do this before creating a document even when its URL is still unknown.
  Report a failed command before any remote write.

## Find the destination record

- `URL` is the stable HTTP or HTTPS URL for the document itself. Use the URL
  returned by the provider or a user-supplied URL verified to address the same
  document. For a new record, prefer the provider's canonical URL. Keep
  temporary links and URLs containing credentials out of sync records.
- Run `sadoku sync list --url "$URL"` without a document filter for the
  resolved URL and any distinct verified URL supplied by the user. Follow
  service guidance for matching a renamed or aliased destination against
  saved URLs. A failed lookup leaves ownership and the baseline unknown.
- If a matching record belongs to another source, or multiple records match the
  same document, report the conflict and stop. For a single record belonging to
  this source, use its fingerprints and record ID to check or update the
  baseline, even if the provider now returns a different URL for the document.
  Add a record only when no match exists.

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
