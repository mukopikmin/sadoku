# One-way sync state

Use the installed Sadoku CLI. Confirm `sadoku --help` lists the sync commands
used here before a sync write. State lives in the configured `sadoku.sqlite3`
alongside the registered source documents. Use the same database for repeat runs.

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
  source snapshot and canonical service representation of the managed body.
  Serialize structured snapshots as UTF-8 JSON with sorted keys and fixed
  separators. Exclude wrapper metadata and volatile identifiers. Reuse the
  same representation on each run. Stop before writing if a complete, stable
  fingerprint cannot be obtained.

## Reserve and complete

`lookup` and the operation commands return JSON with `status` and `mapping`.
A nonzero exit signals an error. Use `sadoku sync list [DOC_ID]` to inspect
mappings, including the last successful sync and pending operations.

1. Run `sadoku sync lookup DOC_ID SERVICE TARGET`. Check for a `pendingToken`
   and recover it before attempting a new write. If a destination already
   exists, read it and calculate its current fingerprint.
2. Run `sadoku sync begin DOC_ID SERVICE TARGET GENERATION SOURCE_HASH [DESTINATION_HASH]`.
   Use the mapping's `generation` or `0` for an unmapped target. Supply the
   observed destination hash whenever the destination exists. Only `ready`
   authorizes the next remote write. For a mapped target, also verify that the
   returned `mappingId` and `destinationId` still match the one you read. If
   either changed, cancel this fresh reservation before any write and start
   from a new lookup. On `stale`, look up and read again. Handle `pending`
   under recovery. `destination-unavailable` means a live hash is required.
3. If creation is needed, run `sadoku sync prepare-create TOKEN FINAL_TITLE`
   with the returned `pendingToken`. Only `create-ready` may dispatch a create.
   Use the returned `creationName` as the remote title so the result remains
   discoverable even if the create response is lost. On `create-prepared`,
   recover the existing attempt. If creation returns an operation ID, save it
   immediately with `sadoku sync record-create TOKEN OPERATION_ID` before polling.
   Once a document ID is known, run `sadoku sync bind TOKEN DESTINATION_ID`
   before any other remote write.
4. Read the new document and establish that its body is empty or already
   matches the intended conversion. If other content is present, stop and
   report a conflict. The ID is already bound, so the reservation can be
   cancelled once it is clear no body write occurred. When continuing, record
   the pre-write fingerprint from that read with
   `sadoku sync bind TOKEN DESTINATION_ID PRE_WRITE_HASH`. Preserve the first
   fingerprint for the operation. For an existing destination, `begin` records
   its ID and the pre-write fingerprint.
5. Verify the live body against the intended conversion. If the mapping has a
   `creationName`, read the current title and rename according to the service
   procedure only while it still matches that temporary name. If it already
   matches `creationTitle`, no rename is needed. Preserve and report an
   independently changed title. Verify a rename or reconcile an uncertain
   response before completing the reservation. Then run
   `sadoku sync finish TOKEN VERIFIED_DESTINATION_HASH`.

## Recover a pending operation

Allow active runs and asynchronous service requests to finish. Once the
previous run has ended, look up the mapping and reconcile the remote state.

- If the ID is missing, check `pendingOperationId` when present. Otherwise, or
  when the operation returned no document ID, use the service procedure to
  look for the exact `creationName` in the intended parent or private account.
  Bind the ID only after verifying one result or receiving an authoritative
  create response. An empty search result can reflect delayed indexing. Keep
  the reservation on ambiguity and ask for the original URL or other evidence.
  Cancel an unbound reservation only when there is evidence creation never
  reached the service or definitively produced no document.
- If the ID is known, read that destination. When its body matches the
  intended conversion of the reserved snapshot, finish after resolving the
  temporary title. Use only a source snapshot whose digest matches
  `pendingSourceHash`. If no earlier pre-write fingerprint exists, record the
  verified live digest before finishing.
- If a known destination has neither a completed write nor an active request,
  use `sadoku sync cancel TOKEN` when the body still matches
  `pendingDestinationHash` or when the write was never attempted or was
  definitively rejected before applying. This preserves the previous baseline,
  any bound new destination, and the pending title change for that destination.
  Start again from lookup. If a write was attempted and the body matches
  neither the pre-write fingerprint nor the intended conversion, report the
  conflict and keep the reservation.

## Detach a destination

When the user asks to remove an idle mapping, look it up and run
`sadoku sync forget MAPPING_ID GENERATION DESTINATION_ID` with the current
`mappingId`, `generation`, and `destinationId`. This deletes the local
association and baseline. Resolve any pending operation first. A replacement
sync starts from lookup and establishes its own baseline. A failed read or
missing destination alone is insufficient evidence to detach automatically.
