# One-way sync records

Use a Sadoku binary whose help includes `sadoku sync record`. Use the same
configured Sadoku database on later runs.

## Identify the source and destination

- `DOC_ID` is the local registered document ID. Find it with
  `sadoku document list` or register the existing file with
  `sadoku document add <markdown-path>`. Recheck the list after an
  already-registered error.
- Use `google-docs` or `notion` as `SERVICE`. An explicit document uses
  `id:<destination-id>` as `TARGET`. A request to sync to a new document uses
  `new:<parent-key>` with the stable parent key from the service procedure.
  Once recorded, the destination can also be found by its ID.
- Run `sadoku sync lookup DOC_ID SERVICE TARGET`. The output is the saved
  record or JSON `null`. Use the record's `destinationId` for the service read.
  With a parent selector and no record, follow the creation procedure below.

## Save a verified result

Hash the exact UTF-8 source snapshot and the stable destination representation
from its service procedure. Use lowercase SHA-256 digests, for example with
`sha256sum` or `shasum -a 256`. On PowerShell, use `Get-FileHash -Algorithm SHA256`
and lowercase the hex value. Serialize structured snapshots as UTF-8 JSON with
sorted keys and fixed separators. Reuse the representation on every run.

Verify the live result with the connector, then run:

```text
sadoku sync record DOC_ID SERVICE TARGET DESTINATION_ID SOURCE_HASH DESTINATION_HASH [MAPPING_ID GENERATION]
```

Omit the final pair for a first record. For an update, supply the `mappingId`
and `generation` observed before the operation. If another run changed the
record, inspect the latest record and live destination again before deciding
whether to record or write. A rejected record does not undo any remote write.

## Check initial creation and recover its result

Check the original create request and response when resuming. For a confirmed
first create, choose a unique temporary title with a random suffix and include
it in the provider request. Keep the response's document ID or async task ID
in the tool context. Read the new body before editing. Only an empty body or
one that already matches the intended conversion may proceed without authorizing
replacement of existing content. When the provider lacks an idempotent create,
start only one first create per source and parent at a time.

If a create may have succeeded, check its operation status and look for the
exact temporary title from that request in the intended provider scope. Use a
document ID only when the provider response or a uniquely verified match
identifies it. A search with no match can reflect delayed indexing. If the
original request cannot be recovered, ask for the created document's URL or
provider evidence. Resume from that document after verifying it. Retry
creation only after confirming the previous attempt produced no document.
Missing local history alone does not establish that a repeated request is a
first create.

After saving the verified record, finalize the title only if it still matches
the temporary title from the original request. Preserve and report a title
edited independently. On an uncertain rename response, read the current
title. The saved record already contains the destination ID for later runs.

## Remove a record

When asked to detach a destination, look up its current record and run
`sadoku sync forget MAPPING_ID GENERATION DESTINATION_ID`. This removes its
local association and fingerprints. Treat a failed read as a reason to check
the destination before deciding whether to detach.
