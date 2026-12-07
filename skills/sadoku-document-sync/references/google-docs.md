# Google Docs procedure

Use the connected Google Drive and Docs tools. Use native Google Docs IDs and
the provider's returned link or `https://docs.google.com/document/d/<ID>/edit`.
Verify a named destination against its Drive folder and native Docs MIME type
(`application/vnd.google-apps.document`). Use the raw folder ID as the parent
key. When the request identifies the connected account's My Drive, resolve its
root to its actual folder ID for the key. Word files and multi-tab Docs are
outside this workflow.

1. For an existing document, read `get_document` with tab content, including
   `revisionId`. Check for exactly one tab. Resolve its body and tab ID from the
   response. For a new document, use `create_file` with the native Docs MIME
   type and the resolved parent folder. In sync mode, use the unique temporary
   title from the sync workflow. Read the returned document before editing.
2. Plan the conversion from the Markdown snapshot. Preserve paragraph text and
   headings, code text, and links. Use native paragraph/text styles and lists
   where supported by the planned batch. Keep literal code and Mermaid source
   readable. Identify required fallbacks for features such as complex tables,
   local images, or relative links before writing. Do not upload additional
   local files or guess a public link.
3. If the current body differs from the planned result, use
   `batch_update_document` with `write_control.requiredRevisionId` set to the
   revision from the same read used for the sync comparison. Use one
   batch for body replacement and styles. Set `tabId` in every relevant Docs
   range or location. Keep the last structural newline of the body when
   deleting the old range. Use the service's UTF-16 indices for insertion and
   styling, accounting for changes such as list indentation removed by bullet
   creation. Apply explicit styles as needed to prevent old styles from being
   inherited. Preserve unrelated Drive metadata. If the revision is missing
   or the batch rejects it, fetch the tab and compare its body again before
   deciding whether to retry. Retry only with the revision from that fresh read
   and while the body still satisfies the write conditions.
4. Read back the tab and compare its body against the planned text and styles.
   If it still shows the previous body, retry the read within the tool's time
   budget. Save the fingerprint only after observing the expected body. Report
   conversions and provide the Docs link.

For fingerprinting, use the managed tab's body content with its ordered
paragraphs, tables, runs, text and paragraph styles, and semantic properties of
referenced lists or embedded objects. Exclude positional indices and revision
IDs. Resolve any referenced object IDs to their semantic values. If the body
includes constructs that cannot be read completely and represented stably,
decline sync for that destination until a suitable destination is available.

## Recover and finalize a created document

Recover the temporary title from the original create request. Search Drive
with filters for that exact name, resolved parent, native Docs MIME type, and
`trashed = false`. Follow pagination and verify the candidate's ID and parent.
After saving the verified sync record, use `update_file` to apply the intended
title while the current name still equals the temporary title.
