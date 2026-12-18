export const markdownStyles = `
  :root {
    color-scheme: light dark;
  }

  .comment-markdown-list > .task-list-item {
    list-style-type: none;
  }

  .markdown-preview .commentable-list-item > .commentable-content {
    padding-block: calc(var(--chakra-spacing-1) / 2);
  }

  .markdown-code-block {
    color: var(--chakra-colors-code-fg);
    white-space: pre;
  }

  :root[data-code-wrap="wrap"] .markdown-code-block {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .markdown-code-block.language-diff {
    font-family: var(--chakra-fonts-diff);
    font-kerning: none;
    font-variant-ligatures: none;
    min-inline-size: 100%;
    inline-size: max-content;
  }

  :root[data-code-wrap="wrap"] .markdown-code-block.language-diff {
    inline-size: 100%;
  }

  .markdown-code-block.language-diff > [data-diff-line] {
    display: inline-block;
    vertical-align: top;
    inline-size: calc(100% + 2 * var(--code-block-padding));
    margin-inline: calc(-1 * var(--code-block-padding));
    padding-inline: var(--code-block-padding);
  }

  .markdown-code-block.language-diff > [data-diff-line="addition"] {
    background-color: var(--chakra-colors-syntax-addition-bg);
  }

  .markdown-code-block.language-diff > [data-diff-line="deletion"] {
    background-color: var(--chakra-colors-syntax-deletion-bg);
  }

  .comment-body-markdown {
    overflow-wrap: anywhere;
  }

  .comment-body-markdown > :last-child,
  .comment-body-markdown > :last-child > :last-child {
    margin-bottom: 0;
  }

  :is(.comment-markdown-body, .commentable-table) :where(th, td) {
    border: 1px solid var(--chakra-colors-border-default);
    padding: var(--chakra-spacing-2) var(--chakra-spacing-3);
  }

  :is(.comment-markdown-body, .commentable-table) th {
    font-weight: 600;
  }

  :is(.comment-markdown-body, .commentable-table) tr {
    border-top: 1px solid var(--chakra-colors-border-muted);
  }

  .markdown-preview {
    display: flex;
    flex-direction: column;
    gap: var(--chakra-spacing-3);
    isolation: isolate;
    position: relative;
  }

  :root[data-wide-tables="true"]:not([data-wide-layout="true"]) #sadoku-client-root {
    --preview-table-available-width: 100vi;
    --preview-table-extra-width: max(
      0px,
      (var(--preview-table-available-width) - var(--preview-max-width)) / 2
    );
  }

  @supports (width: 100cqi) {
    :root[data-wide-tables="true"]:not([data-wide-layout="true"]) #sadoku-client-root {
      container-type: inline-size;
      --preview-table-available-width: 100cqi;
    }
  }

  /* Expand standalone tables into the space around the text column when enabled. */
  .document-paper > .markdown-preview > .markdown-table,
  .document-paper > .markdown-preview > .document-diff-addition > .markdown-table,
  .document-paper > .markdown-preview > .document-diff-deletion .markdown-preview > .markdown-table {
    align-self: end;
    background-color: var(--markdown-highlight-bg, transparent);
    inline-size: max-content;
    min-inline-size: 100%;
    max-inline-size: calc(100% + var(--preview-table-extra-width, 0px));
  }

  [data-inline-comments] > .document-paper > .markdown-preview > .markdown-table,
  [data-inline-comments] > .document-paper > .markdown-preview > .document-diff-addition > .markdown-table,
  [data-inline-comments] > .document-paper > .markdown-preview > .document-diff-deletion .markdown-preview > .markdown-table {
    align-self: center;
    max-inline-size: calc(100% + 2 * var(--preview-table-extra-width, 0px));
  }

  .comment-thread {
    margin: var(--chakra-spacing-2) 0 var(--chakra-spacing-3);
    margin-left: calc(0em - var(--comment-indent-offset, 0em));
  }

  .comment-thread[data-comment-navigation-current],
  .commentable-block:has(> .comment-thread[data-comment-navigation-current]) > .commentable-content,
  .document-diff-deletion:has(.comment-thread[data-comment-navigation-current]) {
    outline: 2px solid var(--chakra-colors-accent);
    outline-offset: 2px;
  }

  [data-document-diff] .comment-thread {
    background: var(--chakra-colors-canvas);
  }

  .review-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }

  .document-paper { min-width: 0; }
  .comment-margin {
    position: relative;
    display: grid;
    min-width: 0;
  }

  /* Share the document's grid row so long threads still extend the scrollable page. */
  .review-layout:not([data-wide-review]) > :is(.document-paper, .comment-margin) {
    grid-area: 1 / 1;
  }
  .review-layout:not([data-wide-review]) > .comment-margin {
    justify-self: start;
    margin-inline-start: calc(100% + 4rem);
    /* Available space to the right of the centered column after the gap and outer margin. */
    inline-size: min(22rem, calc((100vi - var(--preview-max-width)) / 2 - 2.5rem));
  }

  .review-layout[data-wide-review] {
    grid-template-columns: minmax(0, 1fr) minmax(19rem, 29%);
    column-gap: 4.5rem;
  }
  .review-layout[data-wide-review] > .document-paper {
    background: var(--chakra-colors-canvas);
    border: 1px solid var(--chakra-colors-border-muted);
    border-radius: var(--chakra-radii-md);
    padding: clamp(1.25rem, 2.4vw, 2.5rem);
  }

  .margin-card-group { grid-area: 1 / 1; align-self: start; min-width: 0; scroll-margin-block: 6rem; }
  .margin-card-group[data-expanded] { margin-inline-start: -2.5rem; }
  .margin-marker {
    position: absolute;
    inset-inline-end: calc(100% + .5rem);
    scroll-margin-block: 6rem;
  }

  .markdown-preview[data-inspecting-comment] .markdown-range-highlight-selection {
    background: color-mix(in srgb, var(--chakra-colors-selection-comment) 28%, transparent);
    outline: 1px solid var(--chakra-colors-selection-comment);
  }
  .document-diff-deletion[data-inspected-anchor],
  .markdown-preview:not(:has(.markdown-range-highlight-selection)) [data-inspected-anchor] {
    outline: 2px solid var(--chakra-colors-selection-comment);
  }
  .margin-comment {
    background: var(--chakra-colors-canvas);
    border: 1px solid var(--chakra-colors-border-default);
    border-radius: var(--chakra-radii-md);
    padding: var(--chakra-spacing-2);
  }
  .margin-card-group .margin-comment[data-selected] { border-color: var(--chakra-colors-selection-comment); }
  .margin-marker[data-comment-navigation-current] { outline: 2px solid var(--chakra-colors-accent); }

  .markdown-range-highlights {
    inset: 0;
    pointer-events: none;
    position: absolute;
    z-index: -1;
  }

  :root[data-show-highlight-boundaries="true"] .markdown-range-highlight,
  :root[data-show-highlight-boundaries="true"] .commentable-content:not(tr)::before,
  :root[data-show-highlight-boundaries="true"] tr.commentable-content {
    outline: 1px solid var(--chakra-colors-accent);
    outline-offset: -1px;
  }

  .markdown-range-highlight {
    border-radius: var(--chakra-radii-sm);
    left: calc(-1 * var(--chakra-spacing-2));
    position: absolute;
    right: calc(-1 * var(--chakra-spacing-2));
  }

  .markdown-preview [data-revision-kind="addition"] {
    --markdown-highlight-bg: var(--chakra-colors-highlight-addition-bg);
  }

  .markdown-preview [data-revision-kind="deletion"] {
    --markdown-highlight-bg: var(--chakra-colors-highlight-deletion-bg);
  }

  .markdown-preview [data-revision-kind] :where([data-markdown-code-block], pre.mermaid) {
    background: var(--markdown-highlight-bg);
  }

  .markdown-preview [data-revision-kind] pre.mermaid > svg {
    background-color: transparent !important;
  }

  .commentable-content {
    box-sizing: border-box;
    cursor: pointer;
    isolation: isolate;
    position: relative;
    width: 100%;
  }

  .commentable-block {
    margin: 0;
  }

  .commentable-list-item {
    display: contents;
  }

  .commentable-list-item > .commentable-content {
    display: block;
    isolation: auto;
  }

  .comment-markdown-list > li {
    isolation: isolate;
    position: relative;
  }

  .comment-markdown-body {
    display: contents;
  }

  .commentable-content:not(tr)::before,
  .comment-selection-fallback-anchor {
    position: absolute;
    top: 0;
    right: calc(-1 * var(--chakra-spacing-2));
    bottom: 0;
    left: calc(-1 * var(--chakra-spacing-2) - var(--comment-indent-offset, 0em));
    pointer-events: none;
  }

  /* Individual block bounds are shown only by the boundary debug setting.
     Table rows use the overlay directly: pseudo-elements create extra cells. */
  .commentable-content:not(tr)::before {
    content: "";
    z-index: -1;
    border-radius: var(--chakra-radii-sm);
    background: var(--chakra-colors-transparent);
  }

  /* Let the shared block/range highlight show through opaque Markdown surfaces. */
  .markdown-preview :is(
    .commentable-block:hover > .commentable-content,
    .commentable-block:focus-within > .commentable-content,
    .commentable-block-selected > .commentable-content,
    .commentable-block-highlighted > .commentable-content,
    [data-revision-kind]
  ) :is(thead, pre, .code-block__root) {
    background: transparent;
  }

  .document-diff-addition,
  .document-diff-deletion {
    display: flex;
    flex-direction: column;
    gap: var(--chakra-spacing-3);
  }

  .document-diff-addition {
    background: var(--chakra-colors-highlight-addition-bg);
  }

  .document-diff-deletion {
    background: var(--chakra-colors-highlight-deletion-bg);
  }


  /* All interaction states share the padding-inclusive overlay geometry. */
  [data-document-diff] .markdown-range-highlight-comment {
    background: transparent;
    outline: 1px solid var(--chakra-colors-selection-comment);
    outline-offset: -1px;
  }

  [data-document-diff] .markdown-range-highlight-selection,
  [data-document-diff] .markdown-range-highlight-hover {
    background: transparent;
    outline: 2px solid var(--chakra-colors-accent);
    outline-offset: -2px;
  }

  [data-document-diff] > .markdown-range-highlights {
    z-index: 1;
  }

  .mermaid-container .mermaid {
    margin-bottom: 0;
  }

  .mermaid {
    overflow: auto;
    border: 1px solid var(--chakra-colors-border-muted);
    border-radius: var(--chakra-radii-sm);
    padding: var(--chakra-spacing-4);
    background: var(--chakra-colors-canvas-subtle);
    color: var(--chakra-colors-fg);
  }

  /* Mermaid sets an inline SVG background; use its highlighted container instead. */
  .mermaid > svg {
    background: inherit !important;
  }

  .mermaid-zoom-stage {
    display: grid;
    place-items: center;
  }

  .mermaid-zoom-stage > svg {
    display: block;
    width: var(--mermaid-pinch-width, 100%) !important;
    height: var(--mermaid-pinch-height, auto) !important;
    max-width: none !important;
    max-height: none !important;
  }
`;
