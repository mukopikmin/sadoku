# One-way sync state

Use the installed Sadoku CLI. Confirm `sadoku sync` is available before a sync
write. Its state is stored in the configured `sadoku.sqlite3`, alongside the
registered source documents. Use the same database for repeat runs.

## Identify and fingerprint

- `DOC_ID` is the registered local source document ID. Find it with
  `sadoku document list` and reuse it. For an unregistered file, use
  `sadoku document add <markdown-path>` and use the returned ID. If another
  process registered the current file first, recheck the list.
- `SERVICE` is `google-docs` or `notion`. `TARGET` is `id:<document-id>` for an
  existing destination or `new:<parent-key>` for a new document managed in a
  parent. Use the stable parent key from the service reference. After Sadoku
  records the new document's ID, lookup by ID resolves to the same mapping.
- `sadoku sync digest FILE` prints a lowercase SHA-256 digest. Hash the exact
  source snapshot and the canonical service representation of the managed
  body. Serialize structured snapshots as UTF-8 JSON with sorted keys and fixed
  separators. Exclude wrapper metadata and volatile identifiers. Reuse the
  same representation on each run. Stop before writing if a complete, stable
  fingerprint cannot be obtained.

## Reserve and complete

Run these commands with the arguments in the listed order. `lookup` and the
operation commands return JSON with `status` and `mapping` fields. A nonzero
exit signals an error. Use `sadoku sync list [DOC_ID]` to inspect the saved
mappings, including the last successful sync and pending operations.

1. `sadoku sync lookup DOC_ID SERVICE TARGET` returns the mapping or `unmapped`.
   Read the live destination. Check for a `pendingToken` even if the source
   still matches the last verified baseline.
2. Run `sadoku sync begin DOC_ID SERVICE TARGET GENERATION SOURCE_HASH [DESTINATION_HASH]`.
   Use the mapping's `generation` or `0` for an unmapped target. Supply the
   observed destination hash whenever the destination exists. Only `ready`
   authorizes the next remote write. Start from lookup and a fresh read on
   `stale`. Handle `pending` under recovery. `destination-unavailable` means
   a live destination fingerprint is required.
3. After a successful create, run `sadoku sync bind TOKEN DESTINATION_ID` with
   `pendingToken` and the returned ID. Read and fingerprint the new body, then
   run `sadoku sync bind TOKEN DESTINATION_ID PRE_WRITE_HASH` before writing it.
   Sadoku preserves the first pre-write fingerprint and rejects a different
   one for that token. For an existing destination, `begin` records both its ID
   and pre-write fingerprint.
4. Read back the managed body. After verifying the result, run
   `sadoku sync finish TOKEN VERIFIED_DESTINATION_HASH`. This records the
   reserved source snapshot and the verified destination fingerprint.

## Recover a pending operation

Leave active runs and asynchronous service requests alone. Once the previous
run and request have ended, use their status and the live service state:

- If the ID is missing, resolve the original create using a returned operation
  ID or other authoritative service evidence. Bind the verified document ID
  before making another write. A same-title result alone is ambiguous. Cancel
  with `sadoku sync cancel TOKEN` only if the attempt certainly did not create
  a destination. Otherwise retain the reservation and seek the document URL
  or other evidence that can disambiguate.
- If the ID is known, read that document. If its body matches the intended
  conversion, finish with the live digest. Verify against a source snapshot
  whose digest matches `pendingSourceHash`. When no pre-write fingerprint was
  recorded, the protocol has not started the body write. If the freshly read
  body already matches the snapshot, bind its digest and finish.
- If the body still matches `pendingDestinationHash`, or the write was never
  attempted or definitively rejected before applying, `sadoku sync cancel TOKEN`
  releases the reservation while preserving the previous baseline. A new
  document whose ID was bound remains mapped. Start from lookup. If the live
  body matches neither the pre-write fingerprint nor the intended conversion,
  report the conflict and retain the reservation. For a conflict without a
  pending reservation, the user can restore the last synced body or choose
  another destination.

Reservations coordinate runs using the same Sadoku database. Follow the service
procedure to guard against edits made outside Sadoku.
