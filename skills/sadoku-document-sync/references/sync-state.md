# One-way sync state

Run `python3 <skill-dir>/scripts/sync_state.py`. The default database is
`$XDG_STATE_HOME/sadoku/document-sync.sqlite3` or
`~/.local/state/sadoku/document-sync.sqlite3` when `XDG_STATE_HOME` is unset.
Use `--state /absolute/path/to/database.sqlite3` before the subcommand when the
default cannot be written or retained across sessions. Keep one persistent,
private database for the same set of syncs. The database stores canonical local
paths, remote IDs, hashes, and pending operations.

## Identify and fingerprint

- `SOURCE` is the Markdown file path, resolved by the helper. Moving the file
  or changing to another checkout changes its identity.
- `SERVICE` is `google-docs` or `notion`. `TARGET` is `id:<document-id>` for an
  existing document, or `new:<parent-key>` for a document managed in a given
  parent. Use the service reference's stable parent key. Once a new document's
  ID is bound, lookup by that ID resolves to the same mapping. Use the same new
  target key on future runs when the destination is given by its parent.
- `digest FILE` prints a lowercase SHA-256 digest. Use it on the exact source
  snapshot and on the canonical service representation of the managed body.
  Serialize structured destination snapshots as UTF-8 JSON with sorted keys and
  fixed separators. Use the same representation on each run. Exclude wrapper
  metadata and transient identifiers. If a complete, stable fingerprint cannot
  be obtained, stop that sync before writing.

## Reserve and complete

The following commands are arguments to the helper. Except for `digest`, they
return JSON with `status` and `mapping` fields. A nonzero exit signals an error.

1. `lookup SOURCE SERVICE TARGET` returns the saved mapping or `unmapped`.
   Read the live mapped destination before deciding what to write. Check for a
   pending token even if the latest source still matches the previous baseline.
2. `begin SOURCE SERVICE TARGET --generation N --source-hash HASH` reserves a
   write. Supply `--destination-hash HASH` whenever the destination already
   exists. Use the lookup's generation or `0` for an unmapped target. Only
   `ready` authorizes the next remote write. Start again from lookup and a fresh
   read on `stale`. Handle `pending` under recovery. `destination-unavailable`
   means the helper expects a live destination and requires a valid fingerprint.
3. For a newly created remote document, run `bind TOKEN DOCUMENT_ID` immediately
   after getting its ID. Use the returned `pending_token` as `TOKEN`. Read and
   fingerprint the new body, then run `bind TOKEN DOCUMENT_ID --destination-hash HASH`
   before any body write. The helper preserves the first pre-write fingerprint.
   For a known destination, `begin` already records the ID and fingerprint.
4. After verifying the body in the service, run `finish TOKEN DESTINATION_HASH`.
   This records the source snapshot reserved in step 2 and the verified remote
   fingerprint. The source file may have changed since the snapshot was taken.

## Recover a pending operation

If the prior run or its asynchronous service request is still active, leave
its reservation alone. Once it has ended, use its operation status and the live
service state to recover:

- If the ID is missing, resolve the original create using a returned operation
  ID or other authoritative service evidence. Bind the verified document ID
  before making another write. A same-title search result alone is ambiguous.
  If the original attempt certainly did not create a document, cancel it with
  `cancel TOKEN`, then start from lookup. Otherwise keep the reservation and
  ask for the original document URL or other evidence that can disambiguate.
- If the ID is known, read the same document. When the live body matches the
  intended conversion of the reserved snapshot, finish with its live digest.
  Only use a source snapshot whose digest matches `pending_source_hash` for
  this verification.
- If the body is still at `pending_destination_hash`, or the write was never
  attempted or definitively rejected before applying, `cancel TOKEN` releases
  the reservation without advancing the baseline. A new document whose ID was
  bound remains mapped. Start again from lookup. If the body differs from both
  the pre-write fingerprint and the verified intended conversion, report the
  conflict and retain the reservation. For a normal conflict without a pending
  reservation, the user can restore the last synced body or choose another
  destination.

Reservations prevent competing runs that share this database from writing the
same destination. Service-specific write guards handle edits made outside it.
