# Notion procedure

Use the connected Notion tools. Before a content write, read
`notion://docs/notion-flavored-markdown-spec` using Notion fetch or the Notion MCP
resource interface. Fetch the destination and resolve the canonical page ID from
its URL or response. Normalize UUIDs to lowercase hyphenated form. Use a normal
parent page ID as the new target's parent key. For an explicitly chosen private
draft, use `draft:<stable-workspace-id>` as the parent key and select the
matching connection on each run. Creation in a database needs a separate
procedure for the data source and its properties.

1. Convert the source into supported Notion-flavored Markdown while preserving
   the text, hierarchy, and links. Retain code as literal code blocks. Identify
   fallbacks such as complex tables, local images, or relative links before
   writing. Keep the document title in the page properties, and preserve
   existing page properties.
2. For a new page, use `create_pages` with the resolved parent `page_id`, or
   `creation_mode: draft` for the intended private draft. In sync mode, create
   with the unique temporary title from the sync workflow. Poll any returned
   async task ID with `get_async_task` and read the resulting page before
   editing. When the tool calls for showing the new page, follow its current
   instructions. For a one-time copy the initial create can include the body.
3. Use the complete fetched Markdown body both for the fingerprint and as the
   basis of a guarded edit. When replacing an existing managed body, use
   `update_page` with `command: update_content` and one `content_updates` entry.
   Set `old_str` to the exact, unique fetched body and `new_str` to the conversion.
   For an empty page, re-read immediately before using `insert_content`. The connector
   provides no page-level revision precondition, so use a dedicated page and
   avoid runs concurrent with other editors. Reconcile an ambiguous match or a
   rejected edit with a fresh read. Keep child pages, databases, and other
   independently managed blocks outside the replacement. If they prevent an
   exact guarded edit, use a dedicated page for sync. Never enable deletion of
   child content to force an update.
4. Wait for any asynchronous update to complete and report connector warnings.
   For sync, fetch the page again for the baseline and compare it to the planned
   conversion. Use the canonical page URL returned by Notion.

For fingerprinting, use the complete Markdown in the page's content section
with LF line endings. Exclude fetch metadata, title properties, and wrapping
tags. Keep semantic whitespace and formatting. Keep the default
`include_file_urls: false` to retain stable file references. Check `truncated`,
`unknown_block_count`, and `unknown_block_ids` for omitted text or blocks. Stop
sync before writing if the body cannot be read completely.

## Recover and finalize a created page

Check the original async task ID, if available, before searching or retrying.
If it returns no page ID, search within the intended workspace for the temporary
title from the create request. Fetch candidates to verify the exact title and
direct parent or private draft location. After saving the verified sync record,
use `update_page` with `command: update_properties` to set the regular page's
`title` to the intended title while its current title still matches the
temporary one.
