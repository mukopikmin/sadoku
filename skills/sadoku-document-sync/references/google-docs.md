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
   type and the resolved parent folder. In sync mode, use the saved
   `creationName` as the title and bind the returned ID before reading the body.
2. Plan the conversion from the Markdown snapshot. Preserve paragraph text and
   headings, code text, and links. Use native paragraph/text styles and lists
   where supported by the planned batch. Keep literal code and Mermaid source
   readable. Identify required fallbacks for features such as complex tables,
   local images, or relative links before writing. Do not upload additional
   local files or guess a public link.
3. If the current body differs from the planned result, use
   `batch_update_document` with `write_control.requiredRevisionId` set to the
   revision from the same read that supplied the sync fingerprint. Use one
   batch for body replacement and styles. Set `tabId` in every relevant Docs
   range or location. Keep the last structural newline of the body when
   deleting the old range. Use the service's UTF-16 indices for insertion and
   styling, accounting for changes such as list indentation removed by bullet
   creation. Apply explicit styles as needed to prevent old styles from being
   inherited. Preserve unrelated Drive metadata. A missing or rejected revision
   guard requires a fresh read and comparison before any retry.
4. Read back the tab and compare its body against the planned text and styles.
   Include only verified results in the sync baseline. Report conversions and
   provide the Docs link.

For fingerprinting, use the managed tab's body content with its ordered
paragraphs, tables, runs, text and paragraph styles, and semantic properties of
referenced lists or embedded objects. Exclude positional indices and revision
IDs. Resolve any referenced object IDs to their semantic values. If the body
includes constructs that cannot be read completely and represented stably,
decline sync for that destination until a suitable destination is available.

## Recover and finalize a created document

Search Drive for the saved `creationName`. Filter by exact name, resolved parent,
native Docs MIME type, and `trashed = false`. Follow the result's pagination and
verify the single candidate's ID and parent. After binding that ID and verifying
the body, use `update_file` to rename the file to `creationTitle` only if its
current name still equals `creationName`. See the common recovery procedure for
an ambiguous result or an independently edited title.
