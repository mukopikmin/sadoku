# One-way sync records

Use a Sadoku binary with `sadoku sync list`, `add`, `update`, and `delete`.
Use the same configured Sadoku database on later runs.

## Identify the source and destination

- `DOC_ID` is the registered local document ID. Find it with
  `sadoku document list` or register the existing file with
  `sadoku document add <markdown-path>`. Recheck the list after an
  already-registered error.
- Use `notion` as the service. An explicit page uses `id:<page-id>` as
  `TARGET`. A request to sync to a new page uses `new:<parent-key>` with the
  stable parent key from the [Notion procedure](notion.md).
- For a parent selector, run
  `sadoku sync list --document DOC_ID --service notion --target TARGET`.
  Use the record's `destinationId` when present. With an empty result, follow
  the creation procedure.
- Before writing to or recording a known, created, or recovered document, run
  `sadoku sync list --service notion --target id:DESTINATION_ID` without a
  document filter. This also finds records created with a parent selector.
  Stop if another source owns the destination. A matching record for this
  source is its baseline. The list always returns a JSON array.

## Hash and save a verified result

Hash the bytes read directly from the source file for this run. Hash the
Notion page's managed Markdown as described in the [Notion procedure](notion.md).
Use lowercase SHA-256, for example `sha256sum` or `shasum -a 256`. In
PowerShell, use `Get-FileHash -Algorithm SHA256` and lowercase the hex value.
Reuse the same normalization on later runs. Follow the Notion procedure's
pre-write body check when updating an existing page.

Read back the body after a write. If it still has the pre-write content, retry
the read within the available tool time. Wait for the planned conversion to
be visible before changing the record. For an uncertain outcome or a different
body, report the discrepancy and retain the last verified record until it can
be reconciled. On a repeat run, compare all managed content, including formatting
and references. If it exactly matches the planned conversion, save the verified
baseline even if the last record still has older fingerprints. If a record
exists and the live body matches neither the conversion nor that record, report
a conflict. Follow the root workflow for adopting a destination without a record.

After verifying the result, save it with the appropriate command:

```text
sadoku sync add --document DOC_ID --service notion --target TARGET --destination DESTINATION_ID --source-hash SOURCE_HASH --destination-hash DESTINATION_HASH
sadoku sync update RECORD_ID --generation GENERATION --source-hash SOURCE_HASH --destination-hash DESTINATION_HASH
```

For `add`, the `id:` form already supplies the destination ID, so
`--destination` is optional there. For `update`, use the `id` and
`generation` from the record read before the operation. If the record changed,
list it again and verify the live destination before deciding whether to save
or write. A rejected record leaves the remote write as it was.

## Check initial creation and recover its result

Check the original create request and response when resuming. For a confirmed
first create, choose a unique temporary title with a random suffix and include
it in the Notion create request together with the converted body. Keep the
response's page ID or async task ID in the tool context. Verify the resulting
body through reads and report an unverified outcome if it fails to appear.
Unexpected content is a conflict. Start only one first create per source and
parent at a time.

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

When asked to detach a destination, list its current record and run
`sadoku sync delete RECORD_ID --generation GENERATION`. This removes its
local association and fingerprints. Treat a failed read as a reason to check
the destination before deciding whether to detach.
