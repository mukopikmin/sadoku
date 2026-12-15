# Notion procedure

Use the connected Notion tools. Before a content write, read
`notion://docs/notion-flavored-markdown-spec` using Notion fetch or the Notion MCP
resource interface. Fetch the destination and resolve the page ID from its URL
or response for use in Notion tool calls. For a new sync record, save the
canonical page URL returned by Notion. For creation, resolve the parent page or
the intended workspace for an explicitly chosen private draft. Creation in a
database needs a separate procedure for the data source and its properties.

1. Convert the source into supported Notion-flavored Markdown while preserving
   the text, hierarchy, and links. Apply the
   [Markdown conversion rules](#markdown-conversion-rules). Identify unresolved
   conversions before writing. Keep the document title in the page properties,
   and preserve existing page properties.
2. For a new page, use `create_pages` with the converted body in `content`
   and the resolved parent `page_id` or `creation_mode: draft`. In sync mode,
   use a unique temporary title with a random suffix. Poll any returned task ID
   with `get_async_task`. If the fetched page is empty while the request supplied a
   nonempty body, retry the read within the tool's time budget. Report an
   unverified outcome if the body fails to appear. Use reads for this check
   and reserve the existing-page edit path for a separate, authorized update.
   Record the result only after verifying the created body. Follow the tool's
   instructions when showing the new page.
3. When editing an existing page, fetch the complete body immediately before
   writing and compare it with the inspected body. Stop if it changed. Apply
   the [comment-preservation check](#preserve-destination-comments) before
   changing any existing block. For replacement, use `update_page` with
   `command: update_content` and exact, unique matches. Use the smallest eligible
   range of the fetched body as `old_str` and its conversion as `new_str`.
   For an existing empty page, use `insert_content` only when that page has a
   single writer for this operation.
   The connector provides no page-level revision precondition. Use a dedicated
   page and avoid runs concurrent with other editors. Reconcile an ambiguous
   match or a rejected edit with a fresh read. Keep child pages, databases, and
   other independently managed blocks outside the replacement. If they prevent an
   exact guarded edit, use a dedicated page for sync. Never enable deletion of
   child content to force an update.
4. Wait for any asynchronous update to complete and report connector warnings.
   For sync, fetch the page again for the baseline and compare it to the planned
   conversion.

## Match saved sync records after a rename

Notion links can include a page title. A rename, including finalizing the
temporary title used during creation, can change the URL returned by Notion.
In addition to exact URL lookups, use `sadoku sync list` without a document
filter to find saved Notion URLs with the same verified page ID. Recognize the
page ID from the URL or resolve a candidate through Notion. Compare page IDs
independently of UUID casing and hyphens. For a match, follow the ownership and
baseline checks in [sync records](sync-state.md#find-the-destination-record).

For fingerprinting, use the complete Markdown in the page's content section
with LF line endings. Exclude fetch metadata, title properties, and wrapping
tags. Keep semantic whitespace and formatting. Keep the default
`include_file_urls: false` to retain stable file references. Check `truncated`,
`unknown_block_count`, and `unknown_block_ids` for omitted text or blocks. Stop
sync before writing if the body cannot be read completely.

## Markdown conversion rules

- Omit YAML front matter recognized as a metadata block at the start of the
  source file. Other thematic breaks and literal delimiter examples remain
  part of the body.
- Omit actual HTML comments (`<!-- ... -->`) and their contents from the Notion
  body, including inline and multiline comments. Preserve the surrounding
  Markdown structure. Keep comment syntax literal inside code spans and code
  blocks, and keep escaped examples as text.
- Convert GitHub Alerts marked at the start of a quote with `[!NOTE]`, `[!TIP]`,
  `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]` to Notion callouts. Use the
  syntax from the current Notion Markdown specification. Include the alert type
  as a visible label, and preserve its body and structure. Where the connector
  cannot create a callout, use a quote with a visible type label such as
  `> **WARNING**` and report the fallback. Preserve ordinary quotes and
  literal markers outside an alert.
- Resolve reference-style links and images using the source definitions.
  Resolve relative paths from the source file's directory and local heading
  fragments from the source headings. Use the corresponding Notion anchor
  when its address is known, or use a verified, accessible source URL. For
  links or images without a reachable target, retain their labels, alt text,
  or captions as available and report the unresolved references.
- Preserve code verbatim and retain the language label. If Mermaid rendering
  is unavailable, keep the Mermaid source in a code block with its language
  identified and report the fallback.
- Preserve list nesting and task completion states. Use Notion task items
  where supported. Keep visible checked and unchecked markers as a fallback
  when the connector cannot create task items.
- Preserve table headers, row and column order, and all cell contents. If a
  complex table cannot be represented, show the proposed fallback and any
  material loss before writing.
- Preserve footnote references and their note bodies. If native footnotes
  are unavailable, keep visible reference numbers and matching numbered
  notes at the end.
- Convert `<details>` and its `<summary>` to a toggle when supported. Otherwise,
  retain the summary as a visible heading followed by the expanded contents.

For sync, hash the original source bytes and compare the live Notion body to
the converted content. If only omitted front matter or HTML comments changed
and the live body still matches, save the new source hash after verification
and skip the page edit.

## Preserve destination comments

This check applies to both one-time copy and sync on an existing page. Before
replacing, deleting, or recreating blocks, fetch with `include_discussions: true`
to locate inline discussion anchors. Use `get_comments` with
`include_resolved: true` to account for resolved threads as well. Check the
blocks the operation can touch, including descendants of any replaced parent.
Fetch omitted discussions as needed to verify all affected anchors. Use a
clean body read for hashes and `old_str` so discussion annotations stay out of
the comparison and replacement text.

Keep each commented block and its ancestors outside any replacement range
that could recreate the block. Comment anchors depend on the original block
identity. Proceed with a targeted edit only when
its scope can be verified and it still produces the intended result. If a
required edit would touch a protected block, or permissions, truncation, or
an ambiguous anchor prevent verifying the scope, stop before writing. Report
the page and affected blocks or discussion links when known, and retain the
previous sync record. A whole-page replacement is subject to the same check.

## Recover and finalize a created page

Keep the async task ID or page ID from the create response. Check the original
async task ID, if available, before searching or retrying. If it returns no
page ID, search within the intended workspace for the temporary title from the
create request. Fetch candidates to verify the exact title and direct parent or
private draft location. A search with no match can reflect delayed indexing.

After saving the verified sync record, including on a repeat run, use
`update_page` with `command: update_properties` to set the `title` to the
intended title while its current title still matches the temporary one from
the original create. Preserve and report a title edited independently. On an
uncertain rename response, read the current title.
