# Reviewing Markdown

[Back to README](../README.md)

## Preview and refresh

Sadoku opens your browser at `127.0.0.1:3334` (or the next available port).
Use `--no-open` to start without opening a browser, or `--port 4000` to choose
the starting port. `--no-sync` disables automatic external updates. Use **Reload
preview** in a document or **Reload document list** in the list to fetch updates
manually. The server then runs until Ctrl+C.
Run `sadoku --help` to list commands and `sadoku start --help` for preview options.

## Comments and navigation

- Use the **+** button beside a document block to comment. Comments support
  Markdown and replies; discussions can be resolved and reopened. Use the up/down
  arrows in the bottom toolbar to move between visible comment locations.
  Comments appear in the right margin when space is available. **Wide layout**
  uses the full window for the document and comments. Select a comment icon
  to find its card, or select the card’s line number to return to the passage.
  When there is not enough room in the margin, comments appear below their
  passages. Inline comments on table rows appear below the table. Select a row
  and use its comment icon to find its thread, or focus the row and press
  **Enter**. Enable **Inline comments** in **Settings** to use that layout at
  any width.
- **Documents** and **Comments** show how many threads are resolved and how many
  remain for each document. The **Comments** tab shows the remaining count.
- Open **Stale comments** in the preview toolbar to read threads whose target
  lines could no longer be located, along with their original line numbers and
  saved source text when available. Use the same thread actions as in **Comments**,
  including replying and resolving.
- Use **Changes** to compare with the previous saved snapshot, or **Revisions**
  to browse history and restore a local file. **Changes** highlights small edits
  inline in paragraphs, headings, simple list items, and quotes. This includes
  bold and italic text, link labels, and inline code when the formatting stays
  the same. Tables with matching rows, columns, and alignment show edits within
  cells. Code blocks in the same language highlight added and removed lines
  and edits within matching lines. Mermaid diagrams and diff blocks stay separate.
  Larger rewrites, changes to link destinations or structure, and edits
  with comments on removed content show both versions as separate blocks.
  Remote documents are read-only.
- Open **Sync history** in the document toolbar to see saved sync times and
  destination links.
- Directory previews let you browse and create Markdown files. Use **Search
  documents** to filter by a title or a path relative to the preview root.
  Search works alongside tag filters. Use **Reload document list** next to
  **Documents** to detect files added, removed, or restored on disk. Discovery
  limits can be changed in **Settings → Directory discovery**.

## Markdown review features

You can comment on individual lines of quotes, table headers, and table rows.
Shift-click to select a range. The Raw Markdown dialog highlights the selected
source.

In GitHub PR previews, Markdown images can reference files in the PR's head commit
using paths relative to the document or the repository root.

In a local preview, choose **Apply suggestion** in a comment or reply and
confirm to replace the selected lines with the contents of its `suggest` code
block. Applying the suggestion also resolves the comment. The selected text
must still match the original comment selection.

Web links have an external-link icon. Long URLs displayed as link text are
shortened to fit while keeping the full hostname visible. Hover over a URL to
see the full address, or use the browser’s link menu to copy it.
Table columns can be resized by dragging or using the arrow keys on a focused
header boundary. Widths are saved; use **Reset column widths** for automatic sizing.
Tables fit the document column by default and scroll horizontally when they
exceed the available width.

Turn on **Wide layout** under **Settings** to use the available width throughout
the preview. With **Wide layout** off, **Wide tables** lets standalone tables
extend to the right of the text column when comments are shown inline. With
comments in the side margin, tables fit the text column and scroll within it.
