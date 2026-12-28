import { afterEach, describe, expect, it, vi } from "vitest";
import { initializeMermaid } from "../markdown/mermaid";
import type { ActiveComment } from "../models/comment";
import { MarkdownPreview } from "../pages/markdown/MarkdownPreview";
import {
  act,
  createComment,
  createCommentActions,
  createCommentReply,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";
import { renderMarkdown } from "./markdownPreviewTestUtils";

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));

afterEach(() => vi.mocked(initializeMermaid).mockReset());

describe("MarkdownPreview comments", () => {
  it("links a margin marker and card to the selected passage", () => {
    const comment = createComment({
      id: 42,
      startLine: 3,
      endLine: 5,
      body: "Review both paragraphs.",
    });
    if (comment.state !== "active")
      throw new Error("Expected an active comment");
    const { container } = renderMarkdown("# Title\n\nFirst\n\nSecond", [
      comment,
    ]);
    const margin = screen.getByRole("complementary", { name: "Comments" });
    const marker = within(margin).getByRole("button", {
      name: "Show comments on lines 3-5",
    });
    expect(marker.textContent?.trim()).toBe("");
    expect(
      within(margin).queryByRole("heading", { name: /^Comments$/ }),
    ).toBeNull();
    expect(within(margin).queryByText("Reviewer")).toBeNull();
    const body = within(margin).getByText(comment.body);
    expect(container.querySelector(".markdown-preview")?.contains(body)).toBe(
      false,
    );
    const panel = document.getElementById(
      marker.getAttribute("aria-controls")!,
    );
    marker.focus();
    fireEvent.click(marker);
    expect(panel?.contains(body)).toBe(true);
    expect(panel?.hasAttribute("data-expanded")).toBe(true);
    expect(document.activeElement).toBe(panel);
    expect(
      within(margin).queryByRole("button", {
        name: "Show comments on lines 3-5",
      }),
    ).toBeNull();
    expect(
      container
        .querySelector(".markdown-range-highlight-selection")
        ?.getAttribute("data-start-line"),
    ).toBe("3");
    fireEvent.click(screen.getByRole("heading", { name: "Title" }));
    expect(panel?.hasAttribute("data-expanded")).toBe(false);
    expect(
      within(margin).getByRole("button", {
        name: "Show comments on lines 3-5",
      }),
    ).toBe(marker);
    fireEvent.click(
      within(margin).getByRole("button", {
        name: /Open comment 42 in document/,
      }),
    );
    expect(
      container
        .querySelector(".markdown-range-highlight-selection")
        ?.getAttribute("data-end-line"),
    ).toBe("5");
  });

  it("renders comments and replies under their passage in inline mode", async () => {
    const reply = createCommentReply({ body: "Inline reply." });
    const comment = createComment({
      startLine: 3,
      endLine: 3,
      replies: [reply],
    });
    if (comment.state !== "active")
      throw new Error("Expected an active comment");
    const onCreateComment = vi.fn(async () => {});
    const props = {
      actions: createCommentActions({ onCreateComment }),
      comments: [comment],
      markdown: "# Title\n\nBody\n\nNext",
      showHtmlComments: false,
      theme: "default" as const,
    };
    const { container, rerender } = render(
      <MarkdownPreview {...props} inlineComments />,
    );
    const body = screen.getByText("Body");
    const block = body.closest('[data-source-line="3"]');
    expect(block?.contains(screen.getByText(comment.body))).toBe(true);
    expect(block?.contains(screen.getByText(reply.body))).toBe(true);
    expect(
      screen.queryByRole("complementary", { name: "Comments" }),
    ).toBeNull();
    fireEvent.click(body);
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    const editor = screen.getByRole("textbox", { name: "Comment body" });
    expect(block?.contains(editor)).toBe(true);
    fireEvent.change(editor, { target: { value: "New inline comment" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add comment$/ }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(3, "New inline comment", 3),
    );
    rerender(<MarkdownPreview {...props} />);
    expect(
      container
        .querySelector(".markdown-preview")
        ?.contains(screen.getByText(comment.body)),
    ).toBe(false);
  });

  it("shows inline table comments after the full table in row order", () => {
    const middleComment = createComment({
      id: 42,
      startLine: 4,
      endLine: 4,
      body: "Review the middle row.",
    });
    const headerComment = createComment({
      id: 43,
      startLine: 1,
      endLine: 1,
      body: "Review the header.",
    });
    if (middleComment.state !== "active" || headerComment.state !== "active")
      throw new Error("Expected active comments");
    const props = {
      actions: createCommentActions(),
      comments: [middleComment, headerComment],
      markdown:
        "| Task |\n| --- |\n| First |\n| [Middle](#middle) |\n| Last |\n\nNext paragraph.",
      showHtmlComments: false,
      theme: "default" as const,
    };
    const { rerender } = render(<MarkdownPreview {...props} inlineComments />);
    const scrollArea = screen.getByRole("group", { name: "Scrollable table" });
    expect(within(scrollArea).getAllByRole("row")).toHaveLength(4);
    const headerThread = screen
      .getByText(headerComment.body)
      .closest(".comment-thread");
    const middleThread = screen
      .getByText(middleComment.body)
      .closest(".comment-thread");
    expect(scrollArea.closest(".markdown-table")?.nextElementSibling).toBe(
      headerThread,
    );
    expect(headerThread?.nextElementSibling).toBe(middleThread);
    expect(middleThread?.nextElementSibling?.textContent).toBe(
      "Next paragraph.",
    );
    expect(screen.getByText("Line 4").closest(".comment-thread")).toBe(
      middleThread,
    );

    fireEvent.click(screen.getByRole("cell", { name: "Middle" }));
    const marker = screen.getByLabelText<HTMLButtonElement>(
      "Show comments on line 4",
    );
    expect(marker.getAttribute("aria-controls")).toBe(middleThread?.id);
    const scrollIntoView = vi.fn();
    if (!middleThread) throw new Error("Missing middle row comment thread");
    middleThread.scrollIntoView = scrollIntoView;
    fireEvent.click(marker);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(document.activeElement).toBe(middleThread);

    const row = within(scrollArea).getByRole("row", { name: "Middle" });
    const link = within(row).getByRole("link", { name: "Middle" });
    expect(row.tabIndex).toBe(0);
    link.focus();
    fireEvent.keyDown(link, { key: "Enter" });
    expect(document.activeElement).toBe(link);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    const first = within(scrollArea).getByRole("row", { name: "First" });
    expect(first.tabIndex).toBe(-1);
    fireEvent.click(within(first).getByRole("cell"));
    row.focus();
    fireEvent.keyDown(row, { key: "Enter" });
    expect(screen.getByLabelText("Add comment on line 4")).toBeDefined();
    expect(document.activeElement).toBe(middleThread);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);

    rerender(<MarkdownPreview {...props} />);
    expect(
      within(screen.getByRole("complementary", { name: "Comments" })).getByText(
        middleComment.body,
      ),
    ).toBeDefined();
  });

  it("opens a middle row's composer below the table and submits to that row", async () => {
    const onCreateComment = vi.fn(async () => {});
    render(
      <MarkdownPreview
        actions={createCommentActions({ onCreateComment })}
        comments={[]}
        inlineComments
        markdown={"| Task |\n| --- |\n| First |\n| Middle |\n| Last |"}
        showHtmlComments={false}
        theme="default"
      />,
    );
    fireEvent.click(screen.getByRole("cell", { name: "Middle" }));
    fireEvent.click(screen.getByLabelText("Add comment on line 4"));
    const editor = screen.getByRole("textbox", { name: "Comment body" });
    const scrollArea = screen.getByRole("group", { name: "Scrollable table" });
    expect(scrollArea.closest(".markdown-table")?.nextElementSibling).toBe(
      editor.closest(".comment-thread"),
    );
    expect(document.activeElement).toBe(editor);
    fireEvent.change(editor, { target: { value: "Review the middle row." } });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(
        4,
        "Review the middle row.",
        4,
      ),
    );
  });

  it("uses the side rail at a desktop width only when Wide layout is enabled", () => {
    const media = window.matchMedia;
    const spy = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...media(query),
      matches: query.startsWith("(min-width:") && !/(1536px|96rem)/.test(query),
    }));
    try {
      const comment = createComment({ id: 42, body: "Review this passage." });
      if (comment.state !== "active")
        throw new Error("Expected an active comment");
      const props = {
        actions: createCommentActions(),
        comments: [comment],
        markdown: "# Title\n\nBody",
        showHtmlComments: false,
        theme: "default" as const,
      };
      const { rerender } = render(<MarkdownPreview {...props} />);
      expect(
        screen.getByText("Review this passage.").closest(".comment-thread"),
      ).not.toBeNull();
      rerender(<MarkdownPreview {...props} wideLayout />);
      expect(
        within(
          screen.getByRole("complementary", { name: "Comments" }),
        ).getByText("Review this passage."),
      ).not.toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("shows narrow-screen replies inline and keeps focused comment and reply drafts across resizes", () => {
    const originalMatchMedia = window.matchMedia;
    const wideEnough = new EventTarget();
    let matches = false;
    let railQuery = "";
    const spy = vi.spyOn(window, "matchMedia").mockImplementation((query) => {
      if (!/(1536px|96rem)/.test(query)) return originalMatchMedia(query);
      railQuery = query;
      return {
        ...originalMatchMedia(query),
        matches,
        addEventListener: wideEnough.addEventListener.bind(wideEnough),
        removeEventListener: wideEnough.removeEventListener.bind(wideEnough),
      };
    });
    const resize = (next: boolean) => {
      matches = next;
      act(() =>
        wideEnough.dispatchEvent(
          Object.assign(new Event("change"), { media: railQuery, matches }),
        ),
      );
    };
    try {
      const reply = createCommentReply({ body: "Visible reply." });
      const comment = createComment({
        id: 42,
        body: "Mobile review.",
        replies: [reply],
      });
      if (comment.state !== "active")
        throw new Error("Expected an active comment");
      renderMarkdown("# Title\n\nBody", [comment]);
      expect(
        screen.getByText(reply.body).closest(".comment-thread"),
      ).not.toBeNull();
      expect(
        screen.queryByRole("complementary", { name: "Comments" }),
      ).toBeNull();
      fireEvent.click(screen.getByText("Body"));
      fireEvent.click(screen.getByLabelText("Add comment on line 3"));
      const getEditor = () =>
        screen.getByRole<HTMLTextAreaElement>("textbox", {
          name: "Comment body",
        });
      fireEvent.change(getEditor(), { target: { value: "Draft in progress" } });
      resize(true);
      expect(getEditor().closest(".comment-margin")).not.toBeNull();
      expect(getEditor().value).toBe("Draft in progress");
      expect(document.activeElement).toBe(getEditor());
      resize(false);
      expect(getEditor().closest(".comment-thread")).not.toBeNull();
      expect(getEditor().value).toBe("Draft in progress");
      expect(document.activeElement).toBe(getEditor());
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      fireEvent.click(screen.getByRole("button", { name: /^Reply$/ }));
      const getReplyEditor = () =>
        screen.getByRole<HTMLTextAreaElement>("textbox", {
          name: "Reply body",
        });
      fireEvent.change(getReplyEditor(), { target: { value: "Unsent reply" } });
      resize(true);
      expect(getReplyEditor().closest(".comment-margin")).not.toBeNull();
      expect(getReplyEditor().value).toBe("Unsent reply");
      expect(document.activeElement).toBe(getReplyEditor());
      resize(false);
      expect(getReplyEditor().closest(".comment-thread")).not.toBeNull();
      expect(getReplyEditor().value).toBe("Unsent reply");
      expect(document.activeElement).toBe(getReplyEditor());
    } finally {
      spy.mockRestore();
    }
  });

  it("selects a range from a table header through a rendered Mermaid diagram", async () => {
    vi.mocked(initializeMermaid).mockImplementation(async () => {
      const diagram = document.querySelector("pre.mermaid");
      if (diagram && !diagram.querySelector("svg")) {
        diagram.innerHTML =
          '<svg role="img" aria-label="Example diagram"><rect width="100" height="50" /></svg>';
      }
    });
    const { container } = renderMarkdown(
      "| Header |\n| --- |\n| Value |\n\n```mermaid\ngraph TD; A --> B\n```\n",
    );
    const header = screen.getByRole("columnheader", { name: "Header" });
    const diagram = await screen.findByRole("img", { name: "Example diagram" });

    fireEvent.click(header);
    expect(screen.getByLabelText("Add comment on line 1")).not.toBeNull();
    fireEvent.click(diagram.querySelector("rect")!, { shiftKey: true });
    expect(screen.getByLabelText("Add comment on lines 1-7")).not.toBeNull();
    expect(
      container
        .querySelector(".markdown-range-highlight-selection")
        ?.getAttribute("data-end-line"),
    ).toBe("7");
    expect(screen.getByRole("img", { name: "Example diagram" })).toBe(diagram);

    fireEvent.click(diagram.querySelector("rect")!);
    expect(screen.getByLabelText("Add comment on lines 5-7")).not.toBeNull();
    fireEvent.click(diagram.querySelector("rect")!);
    expect(screen.queryByLabelText("Add comment on lines 5-7")).toBeNull();
  });

  it("submits a new comment with command or control enter", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = renderMarkdown("# Title\n\nBody\n", [], {
      onCreateComment,
    });
    const getTitleLine = () =>
      container.querySelector('[data-source-line="1"] h1');
    const getBodyLine = () =>
      container.querySelector('[data-source-line="3"] p');
    expect(getTitleLine()).not.toBeNull();
    expect(getBodyLine()).not.toBeNull();

    fireEvent.click(getTitleLine()!);
    fireEvent.click(screen.getByLabelText("Add comment on line 1"));
    expect(document.activeElement).toBe(
      screen.getByPlaceholderText("Write a GitHub PR comment..."),
    );
    fireEvent.change(
      screen.getByPlaceholderText("Write a GitHub PR comment..."),
      { target: { value: "Mac shortcut." } },
    );
    fireEvent.keyDown(
      screen.getByPlaceholderText("Write a GitHub PR comment..."),
      { key: "Enter", metaKey: true },
    );

    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(1, "Mac shortcut.", 1),
    );
    await waitFor(() =>
      expect(
        screen.queryByPlaceholderText("Write a GitHub PR comment..."),
      ).toBeNull(),
    );

    fireEvent.click(getBodyLine()!);
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    expect(document.activeElement).toBe(
      screen.getByPlaceholderText("Write a GitHub PR comment..."),
    );
    fireEvent.change(
      screen.getByPlaceholderText("Write a GitHub PR comment..."),
      { target: { value: "Control shortcut." } },
    );
    fireEvent.keyDown(
      screen.getByPlaceholderText("Write a GitHub PR comment..."),
      { key: "Enter", ctrlKey: true },
    );

    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(3, "Control shortcut.", 3),
    );
  });

  it("does not add duplicate source line controls for blockquotes", () => {
    const { container } = renderMarkdown(`> Quoted text
`);

    const blockquote = container.querySelector("blockquote");

    expect(blockquote?.querySelector("p")?.textContent).toBe("Quoted text");
    expect(container.querySelectorAll('[data-source-line="1"]')).toHaveLength(
      1,
    );
  });

  it("posts a comment on a single quoted source line across Markdown breaks and formatting", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = renderMarkdown(
      "Intro\r\n\r\n> **First\r\n> second**  \r\n> third\r\n>\r\n> > Fourth",
      [],
      { onCreateComment },
    );
    const blocks = container.querySelectorAll<HTMLElement>(
      "blockquote [data-source-line]",
    );
    expect(
      [...blocks].map((block) => [
        block.dataset.sourceLine,
        block.dataset.sourceEndLine,
      ]),
    ).toEqual([
      ["3", "3"],
      ["4", "4"],
      ["5", "5"],
      ["6", "6"],
      ["7", "7"],
    ]);
    const second = screen.getByText("second", { selector: "strong" });
    fireEvent.click(second);
    fireEvent.click(screen.getByLabelText("Add comment on line 4"));
    fireEvent.click(screen.getByRole("button", { name: "Suggest edit" }));
    expect(container.querySelector("textarea")?.value).toBe(
      "```suggest\n> second**  \n```",
    );
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Review second line." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(4, "Review second line.", 4),
    );
  });

  it("keeps decoded newlines and trimmed code spans on their original quote lines", () => {
    const { container } = renderMarkdown(
      "> One &NewLine; two\n> three with `\n> code\n> ` end",
    );
    const line = (n: number) =>
      container.querySelector(`[data-source-line="${n}"] p`);
    expect(line(1)?.textContent).toMatch(/One\s+two/);
    expect(line(2)?.textContent).toContain("three with");
    expect(line(3)?.querySelector("code")?.textContent).toBe("code");
    expect(line(4)?.textContent).toContain("end");
  });

  it("anchors an existing quote-wide thread once and extends a selection across quote lines", () => {
    const comment: ActiveComment = {
      author: { type: "human" },
      body: "Review this quote.",
      id: 1,
      startLine: 1,
      endLine: 3,
      originalStartLine: 1,
      originalEndLine: 3,
      state: "active",
      createdAt: "2026-06-05T00:00:00.000Z",
      updatedAt: "2026-06-05T00:00:00.000Z",
    };
    renderMarkdown("> First\nlazy continuation\n> Third", [comment]);
    expect(
      screen
        .getByText(comment.body)
        .closest("[data-margin-card]")
        ?.getAttribute("data-margin-card"),
    ).toBe("current-3");
    fireEvent.click(screen.getByText("First"));
    fireEvent.click(screen.getByText("lazy continuation"), { shiftKey: true });
    expect(screen.getByLabelText("Add comment on lines 1-2")).not.toBeNull();
  });

  it("does not add duplicate source line controls for loose list paragraphs", () => {
    const { container } = renderMarkdown(`- Parent item

  More detail
`);

    expect(container.querySelector("li p")?.textContent).toBe("Parent item");
    expect(container.querySelectorAll('[data-source-line="1"]')).toHaveLength(
      1,
    );
    expect(container.querySelectorAll('[data-source-line="3"]')).toHaveLength(
      1,
    );
  });

  it("resolves inline comments from the preview", async () => {
    const onResolveComment = vi.fn(async () => {});
    renderMarkdown(
      "# Title\n\nBody\n",
      [
        {
          body: "Clarify this.",
          author: { type: "human" },
          createdAt: "2026-06-05T00:00:00.000Z",
          id: 1,
          endLine: 3,
          originalEndLine: 3,
          originalStartLine: 3,
          startLine: 3,
          sourceHash: "example",
          sourceText: "Body",
          state: "active",
          updatedAt: "2026-06-05T00:00:00.000Z",
        },
      ],
      { onResolveComment },
    );

    screen.getByRole("button", { name: "Resolve" }).click();

    await waitFor(() => expect(onResolveComment).toHaveBeenCalledWith(1));
  });

  it("renders a range comment once at its end line", async () => {
    const { container } = renderMarkdown("# Title\n\nBody\n", [
      {
        body: "Clarify this range.",
        author: { type: "human" },
        createdAt: "2026-06-05T00:00:00.000Z",
        endLine: 3,
        id: 1,
        startLine: 1,
        originalEndLine: 3,
        originalStartLine: 1,
        sourceHash: "example",
        sourceText: "# Title\n\nBody",
        state: "active",
        updatedAt: "2026-06-05T00:00:00.000Z",
      },
    ]);

    expect(screen.getByText("Lines 1-3")).not.toBeNull();
    expect(screen.getByText("#1")).not.toBeNull();
    screen.getByRole("button", { name: "More actions" }).click();
    expect((await screen.findByRole("menu")).textContent).not.toContain(
      "Lines 1-3",
    );
    expect(screen.getAllByText("Clarify this range.")).toHaveLength(1);
    expect(
      container.querySelector('[data-margin-card="current-1"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-margin-card="current-3"]'),
    ).not.toBeNull();
    expect(
      container.querySelector(".markdown-range-highlight-comment"),
    ).not.toBeNull();
    expect(
      container
        .querySelector('[data-source-line="3"]')
        ?.classList.contains("commentable-block-highlighted"),
    ).toBe(true);
  });

  it("renders a range comment at the last commentable line in its range", () => {
    const { container } = renderMarkdown(
      "# Title\n\nFirst line\ncontinued line\n\nAfter\n",
      [
        {
          body: "Clarify the changed range.",
          author: { type: "human" },
          createdAt: "2026-06-05T00:00:00.000Z",
          endLine: 4,
          id: 1,
          startLine: 1,
          originalEndLine: 4,
          originalStartLine: 1,
          sourceHash: "example",
          sourceText: "# Title\n\nFirst line\ncontinued line",
          state: "active",
          updatedAt: "2026-06-05T00:00:00.000Z",
        },
      ],
    );

    expect(screen.getAllByText("Clarify the changed range.")).toHaveLength(1);
    expect(
      container.querySelector('[data-margin-card="current-3"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-margin-card="current-6"]'),
    ).toBeNull();
  });

  it("renders one selection range spanning the selected source lines", () => {
    const { container } = renderMarkdown("# Title\n\nBody\n");
    const titleBlock = container.querySelector<HTMLElement>(
      '[data-source-line="1"]',
    );
    const bodyBlock = container.querySelector<HTMLElement>(
      '[data-source-line="3"]',
    );
    const titleContent = titleBlock?.querySelector<HTMLElement>(
      ":scope > .commentable-content",
    );
    const bodyContent = bodyBlock?.querySelector<HTMLElement>(
      ":scope > .commentable-content",
    );
    expect(titleContent).not.toBeNull();
    expect(bodyContent).not.toBeNull();

    fireEvent.click(titleContent!);
    fireEvent.click(bodyContent!, { shiftKey: true });

    const highlight = container.querySelector<HTMLElement>(
      ".markdown-range-highlight-selection",
    );
    expect(highlight).not.toBeNull();
    expect(highlight?.dataset.startLine).toBe("1");
    expect(highlight?.dataset.endLine).toBe("3");
    expect(
      container.querySelectorAll(".markdown-range-highlight-selection"),
    ).toHaveLength(1);
    expect(screen.getByLabelText("Add comment on lines 1-3")).not.toBeNull();
    expect(
      titleBlock?.classList.contains("commentable-block-range-selected"),
    ).toBe(false);
    expect(
      bodyBlock?.classList.contains("commentable-block-range-selected"),
    ).toBe(false);
  });

  it("merges saved ranges and gives the active selection priority", () => {
    const comments: ActiveComment[] = [
      {
        body: "First range",
        author: { type: "human" },
        createdAt: "2026-06-05T00:00:00.000Z",
        endLine: 3,
        id: 1,
        originalEndLine: 3,
        originalStartLine: 1,
        state: "active",
        startLine: 1,
        updatedAt: "2026-06-05T00:00:00.000Z",
      },
      {
        body: "Adjacent range",
        author: { type: "human" },
        createdAt: "2026-06-05T00:00:00.000Z",
        endLine: 5,
        id: 2,
        originalEndLine: 5,
        originalStartLine: 4,
        state: "active",
        startLine: 4,
        updatedAt: "2026-06-05T00:00:00.000Z",
      },
    ];
    const { container } = renderMarkdown(
      "# Title\n\nFirst\n\nSecond\n",
      comments,
    );
    expect(
      container.querySelectorAll(".markdown-range-highlight-comment"),
    ).toHaveLength(1);
    expect(
      container.querySelector<HTMLElement>(".markdown-range-highlight-comment")
        ?.dataset.endLine,
    ).toBe("5");

    fireEvent.click(
      container.querySelector('[data-source-line="1"] .commentable-content')!,
    );
    fireEvent.click(
      container.querySelector('[data-source-line="3"] .commentable-content')!,
      { shiftKey: true },
    );

    const savedHighlight = container.querySelector<HTMLElement>(
      ".markdown-range-highlight-comment",
    );
    expect(savedHighlight?.dataset.startLine).toBe("4");
    expect(savedHighlight?.dataset.endLine).toBe("5");
    expect(
      container.querySelectorAll(".markdown-range-highlight-selection"),
    ).toHaveLength(1);
  });

  it("shows and clears a single-line comment selection", () => {
    const { container } = renderMarkdown("# Title\n\nBody\n");

    const getLine = () => container.querySelector('[data-source-line="3"] p');
    const block = container.querySelector<HTMLElement>(
      '[data-source-line="3"]',
    );
    expect(block?.dataset.sourceLine).toBe("3");
    expect(block?.dataset.sourceEndLine).toBe("3");
    expect(getLine()).not.toBeNull();
    expect(screen.queryByLabelText("Add comment on line 3")).toBeNull();

    fireEvent.click(getLine()!);

    expect(screen.getByLabelText("Add comment on line 3")).not.toBeNull();
    expect(
      container
        .querySelector('[data-source-line="3"]')
        ?.classList.contains("commentable-block-range-selected"),
    ).toBe(true);

    fireEvent.click(getLine()!);

    expect(screen.queryByLabelText("Add comment on line 3")).toBeNull();
    expect(
      container
        .querySelector('[data-source-line="3"]')
        ?.classList.contains("commentable-block-range-selected"),
    ).toBe(false);
  });

  it("keeps the Markdown DOM mounted when comment selection changes", () => {
    const { container } = renderMarkdown("# Title\n\nBody text\n");
    const body = container.querySelector('[data-source-line="3"] p');
    expect(body).not.toBeNull();

    fireEvent.click(body!);

    expect(container.querySelector('[data-source-line="3"] p')).toBe(body);
  });

  it("preserves native text selection without changing the selected comment line", () => {
    const { container } = renderMarkdown("# Title\n\nBody text\n");
    const getBody = () => container.querySelector('[data-source-line="3"] p');
    expect(getBody()).not.toBeNull();

    const body = getBody();
    const text = body?.firstChild;
    expect(body).not.toBeNull();
    expect(text).not.toBeNull();
    expect(fireEvent.mouseDown(body!)).toBe(true);
    const range = document.createRange();
    range.setStart(text!, 0);
    range.setEnd(text!, 4);
    const selection = globalThis.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    fireEvent.click(body!);

    expect(selection?.toString()).toBe("Body");
    expect(screen.queryByLabelText("Add comment on line 3")).toBeNull();

    selection?.removeAllRanges();
    fireEvent.click(body!);
    expect(screen.getByLabelText("Add comment on line 3")).not.toBeNull();

    selection?.addRange(range);

    fireEvent.click(body!);

    expect(selection?.toString()).toBe("Body");
    expect(screen.getByLabelText("Add comment on line 3")).not.toBeNull();
  });

  it("creates comments for a selected line range", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = renderMarkdown("# Title\n\nBody\n", [], {
      onCreateComment,
    });
    expect(container.querySelector('[data-source-line="1"] h1')).not.toBeNull();
    expect(container.querySelector('[data-source-line="3"] p')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-source-line="1"] h1')!);
    fireEvent.click(container.querySelector('[data-source-line="3"] p')!, {
      shiftKey: true,
    });

    fireEvent.click(screen.getByLabelText("Add comment on lines 1-3"));
    expect(screen.getByText(/Commenting on lines 1-3/)).not.toBeNull();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Review this line range." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));

    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(
        1,
        "Review this line range.",
        3,
      ),
    );
  });

  it("inserts a suggest block with the selected Markdown source into the comment", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = renderMarkdown("# Title\n\nBody\n", [], {
      onCreateComment,
    });

    fireEvent.click(container.querySelector('[data-source-line="1"] h1')!);
    fireEvent.click(container.querySelector('[data-source-line="3"] p')!, {
      shiftKey: true,
    });
    fireEvent.click(screen.getByLabelText("Add comment on lines 1-3"));
    const suggestButton = screen.getByRole("button", { name: "Suggest edit" });
    expect(suggestButton.textContent).toBe("");
    expect(
      suggestButton.querySelector('svg[aria-hidden="true"]'),
    ).not.toBeNull();
    fireEvent.click(suggestButton);

    const textbox = screen.getByRole("textbox", {
      name: "Comment body",
    });
    expect((textbox as HTMLTextAreaElement).value).toBe(
      "```suggest\n# Title\n\nBody\n```",
    );
    expect(document.activeElement).toBe(textbox);
    const body =
      "Please update this.\n\n```suggest\n# Better title\n\nRevised body\n```\n\nThanks!";
    fireEvent.change(textbox, {
      target: { value: body },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));

    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(1, body, 3),
    );
  });

  it("preserves the draft when inserting suggestions containing code fences", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = renderMarkdown("```ts\nconst value = 1;\n```\n", [], {
      onCreateComment,
    });
    fireEvent.click(container.querySelector('[data-source-line="1"] pre')!);
    fireEvent.click(screen.getByLabelText("Add comment on lines 1-3"));
    const textbox = screen.getByRole("textbox", { name: "Comment body" });
    fireEvent.change(textbox, {
      target: { value: "Please revise this example." },
    });

    const suggestion = "````suggest\n```ts\nconst value = 1;\n```\n````";
    fireEvent.click(screen.getByRole("button", { name: "Suggest edit" }));
    expect((textbox as HTMLTextAreaElement).value).toBe(
      `Please revise this example.\n\n${suggestion}`,
    );
    fireEvent.click(screen.getByRole("button", { name: "Suggest edit" }));
    const body = `Please revise this example.\n\n${suggestion}\n\n${suggestion}`;
    expect((textbox as HTMLTextAreaElement).value).toBe(body);
    fireEvent.keyDown(textbox, { key: "Enter", ctrlKey: true });
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(1, body, 3),
    );
  });

  it("prevents native text selection when Shift+click extends a comment range", () => {
    renderMarkdown("# Title\n\nBody [Link](https://example.org)\n");
    const title = screen.getByRole("link", { name: "Title" });
    const link = screen.getByRole("link", { name: "Link" });
    fireEvent.click(screen.getByText("Body"));

    expect(fireEvent.mouseDown(link, { shiftKey: true })).toBe(true);
    expect(fireEvent.mouseDown(title, { shiftKey: true, button: 2 })).toBe(
      true,
    );
    expect(fireEvent.mouseDown(title, { shiftKey: true })).toBe(false);
    fireEvent.click(title, { shiftKey: true });

    expect(screen.getByLabelText("Add comment on lines 1-3")).not.toBeNull();
  });

  it("clears an existing text selection in another block when extending a comment range", () => {
    renderMarkdown("# Title\n\nSelected text\n\nBody\n");
    const title = screen.getByRole("heading", { name: "Title" });
    const body = screen.getByText("Body");
    fireEvent.click(title);

    const nativeRange = document.createRange();
    nativeRange.selectNodeContents(screen.getByText("Selected text"));
    const nativeSelection = globalThis.getSelection();
    nativeSelection?.removeAllRanges();
    nativeSelection?.addRange(nativeRange);
    expect(nativeSelection?.toString()).toBe("Selected text");

    fireEvent.mouseDown(body, { shiftKey: true });
    fireEvent.click(body, { shiftKey: true });

    expect(nativeSelection?.toString()).toBe("");
    expect(screen.getByLabelText("Add comment on lines 1-5")).not.toBeNull();
  });

  it("selects only the clicked line without the shift key", () => {
    const { container } = renderMarkdown("# Title\n\nBody\n");

    fireEvent.click(container.querySelector('[data-source-line="1"] h1')!);
    fireEvent.click(container.querySelector('[data-source-line="3"] p')!);

    expect(screen.getByLabelText("Add comment on line 3")).not.toBeNull();
    expect(screen.queryByLabelText("Add comment on lines 1-3")).toBeNull();
  });

  it("creates comments on the clicked nested list item line", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = renderMarkdown(
      `- parent
  - child
    1. ordered child
`,
      [],
      { onCreateComment },
    );
    const orderedChild = container.querySelector(
      '[data-source-line="3"] .commentable-content',
    );
    expect(orderedChild).not.toBeNull();

    fireEvent.click(orderedChild!);
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Review nested item." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));

    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(3, "Review nested item.", 3),
    );
  });
});
