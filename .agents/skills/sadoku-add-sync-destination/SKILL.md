---
name: sadoku-add-sync-destination
description: Add support for an external document destination to Sadoku's document sync skill. Use when asked to implement a new service or connector for Markdown transfer or one-way sync in this repository.
---

# Add a Sadoku document sync destination

Read the repository instructions and [the document sync skill](../../../skills/sadoku-document-sync/SKILL.md).
Use the existing service procedures as examples of how the runtime skill uses
connected tools. Read the [sync state contract](../../../skills/sadoku-document-sync/references/sync-state.md)
when implementing sync. Communicate in the user's language.

## Establish the service capabilities

1. Identify the service, intended destination object, and requested operations.
   Inspect the available connector's tool definitions or the provider's official
   documentation for the supported integration. Check how it resolves the
   account or workspace, destination ID, parent, and edit access.
2. Verify support separately for creating a document, updating an existing body,
   reading it back, and handling conflicts. Offer repeatable sync only when the
   managed body has a stable identity and a complete, repeatable fingerprint.
   Use a conditional write or a targeted edit that preserves or rejects
   concurrent changes. If the provider only supports a single transfer, expose
   the copy workflow for that service.

## Wire the destination into the workflow

1. Add a service procedure under `skills/sadoku-document-sync/references/` and
   link it from the runtime `SKILL.md`. Add the service to the runtime skill
   description and name the supported operations in the route. Keep tool names,
   IDs and URLs, creation and edit steps, write guards, and format limitations in
   the service procedure. Reuse the root workflow for shared decisions.
2. Specify how Markdown is converted, how material loss is identified, and how
   to verify the written result. Cover create, update, and ambiguous outcomes for
   the operations exposed. Preserve content and settings outside the managed
   body. For sync creation, document how to check a provider operation or
   find an exact temporary name in the intended parent. Check the first body
   read for independent edits before writing.
3. For sync support, choose a lowercase service key and canonical destination
   IDs and parent keys. Include the workspace in any identifier the provider
   can reuse across workspaces. Specify the exact data to hash, retaining
   meaningful edits and omitting volatile metadata. Use `sadoku sync list`
   to find the last verified record and `add` or `update` after the connector
   confirms the body. Describe conflict detection, the limits of the provider's
   write guard, and delayed read-back. Preserve keys and fingerprint rules for
   saved records.
4. Update the supported destinations in `docs/cli-and-agents.md` and apply the
   APM package versioning rule in `AGENTS.md` to the distributed skill changes.

## Verify before reporting

- Check skill metadata, the root route, and local reference links. Trace the
  requested operation from the user's prompt through the service procedure to
  verified output. Check that unsupported operations produce a clear result.
- For sync, trace a status-only check, first creation, an identical repeat, an
  update, a manual destination edit, and interruption before saving the record.
  Check that status ends after the reads. If creation includes the body,
  verify that delayed visibility leads to another read. Trace how the verified
  body is recorded after an interruption.
- Use an authorized disposable destination for live connector checks when
  available. Report the operations actually exercised and any limits still
  unverified in the live service.
