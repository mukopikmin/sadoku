import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveComment, UnresolvedComment } from "../models/comment";
import { MarkdownPreview } from "../pages/markdown/MarkdownPreview";
import {
  cleanup,
  createComment,
  createCommentActions,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));
afterEach(cleanup);

const preview = (
  markdown: string,
  previousMarkdown?: string,
  documentPath?: string,
) => (
  <MarkdownPreview
    actions={createCommentActions()}
    comments={[]}
    documentPath={documentPath}
    markdown={markdown}
    previousMarkdown={previousMarkdown}
    showHtmlComments
    theme="default"
  />
);

describe("rendered document diff", () => {
  it.each([
    ["# Title\n\nOld text", "# Title", "Old text", 3, undefined],
    ["- Keep\n- Removed", "- Keep", "- Removed", 2, undefined],
    ["---\nname: Old\n---\n\nBody", "Body", "name: Old", 2, "SKILL.md"],
  ])(
    "attaches stale threads to removed content and preserves their actions",
    async (previousMarkdown, markdown, sourceText, line, documentPath) => {
      const onResolveComment = vi.fn(async () => {});
      const comments = [
        createComment({
          state: "stale",
          body: "Review deleted content",
          startLine: line,
          endLine: line,
          sourceText,
        }),
      ];
      const props = {
        actions: createCommentActions({ onResolveComment }),
        comments: comments as UnresolvedComment[],
        markdown,
        documentPath,
        showHtmlComments: true,
        theme: "default" as const,
      };
      const { rerender } = render(
        <MarkdownPreview {...props} previousMarkdown={previousMarkdown} />,
      );
      const margin = screen.getByRole("complementary", { name: "Comments" });
      expect(within(margin).getByText("Review deleted content")).not.toBeNull();
      expect(within(margin).getByText("Stale")).not.toBeNull();
      fireEvent.click(
        within(margin).getByRole("button", { name: /^Resolve$/ }),
      );
      await waitFor(() => expect(onResolveComment).toHaveBeenCalledWith(1));
      rerender(<MarkdownPreview {...props} />);
      expect(screen.queryByText("Review deleted content")).toBeNull();
      rerender(
        <MarkdownPreview {...props} previousMarkdown={previousMarkdown} />,
      );
      expect(screen.getAllByText("Review deleted content")).toHaveLength(1);
    },
  );

  it("shows old content before new content at the change, leaving context unchanged", () => {
    const { container, rerender } = render(
      preview(
        "# Title\n\nCompletely rewritten\n\nEnd",
        "# Title\n\nOriginal paragraph\n\nEnd",
      ),
    );
    const removed = screen.getByRole("group", { name: "Removed content" });
    const added = screen.getByRole("group", { name: "Added content" });
    expect(removed.textContent).toContain("Original paragraph");
    expect(added.textContent).toContain("Completely rewritten");
    expect(
      removed.compareDocumentPosition(added) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Title" })).toHaveLength(1);
    expect(screen.getAllByText("End")).toHaveLength(1);
    expect(removed.querySelector("[data-source-line]")).toBeNull();
    expect(
      container.querySelector('[data-source-line="3"]')?.textContent,
    ).toContain("Completely rewritten");
    rerender(preview("# Title\n\nCompletely rewritten\n\nEnd"));
    expect(screen.queryByText("Original paragraph")).toBeNull();
    expect(screen.queryByRole("group", { name: "Added content" })).toBeNull();
  });

  it("shows a small prose edit inline and keeps adjacent context unchanged", () => {
    const unchangedLine = "この設定は全環境に適用されます。";
    const previousParagraph = `処理は30秒で終了します。\n${unchangedLine}`;
    const currentParagraph = `処理は45秒で終了します。\n${unchangedLine}`;
    const { container } = render(
      preview(
        `# 設定\n\n${currentParagraph}\n\n次の段落。`,
        `# 設定\n\n${previousParagraph}\n\n次の段落。`,
      ),
    );
    const paragraph = container.querySelector('[data-source-line="3"] p');
    expect(paragraph?.querySelector("del")?.textContent).toBe("30");
    expect(paragraph?.querySelector("ins")?.textContent).toBe("45");
    expect(paragraph?.textContent).toBe(
      `処理は3045秒で終了します。\n${unchangedLine}`,
    );
    expect(screen.getAllByText("次の段落。")).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Removed content" })).toBeNull();
    expect(
      container
        .querySelector('[data-source-line="3"]')
        ?.getAttribute("data-source-end-line"),
    ).toBe("4");
  });

  it("keeps current heading links and list structure for inline edits", () => {
    const { container } = render(
      preview(
        "# Report 2026\n\n- First\n- メール通知を有効にする\n- End",
        "# Report 2025\n\n- First\n- 通知を有効にする\n- End",
      ),
    );
    expect(screen.getByRole("heading").id).toBe("report-2026");
    expect(container.querySelector("h1 del")?.textContent).toBe("2025");
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(container.querySelector("li ins")?.textContent).toBe("メール");
    fireEvent.click(screen.getByText("メール"));
    expect(screen.getByLabelText("Add comment on line 4")).not.toBeNull();
  });

  it.each([
    ["30日", "90日", "30", "90"],
    ["Enable notifications", "Disable notifications", "Enable", "Disable"],
  ])(
    "shows complete numbers and words in %s",
    (previous, current, removed, added) => {
      const { container } = render(preview(current, previous));
      expect(container.querySelector("del")?.textContent).toBe(removed);
      expect(container.querySelector("ins")?.textContent).toBe(added);
    },
  );

  it("removes a whole emoji inline and restores plain text when toggled off", () => {
    const { container, rerender } = render(
      preview("Hello world", "Hello 👩‍💻world"),
    );
    expect(container.querySelector("del")?.textContent).toBe("👩‍💻");
    expect(container.querySelector("ins")).toBeNull();
    rerender(preview("Hello world"));
    expect(container.querySelector("del")).toBeNull();
    expect(screen.getByText("Hello world")).not.toBeNull();
  });

  it.each([
    ["## Same title 2", "# Same title 1"],
    ["One paragraph split", "One paragraph\n\nsplit"],
    ["A **bold** change", "A *bold* edit"],
    ["**New** [guide](/new)", "**Old** [guide](/old)"],
    ['[New guide](/docs "New")', '[Old guide](/docs "Old")'],
    ["[New][ref]\n\n[ref]: /new", "[Old][ref]\n\n[ref]: /old"],
    ["> One\n> Two", "> One"],
    ["甲1乙2丙3丁4戊5終わり", "甲6乙7丙8丁9戊0終わり"],
  ])(
    "keeps structural or scattered changes as blocks: %s",
    (current, previous) => {
      const { container } = render(preview(current, previous));
      expect(container.querySelector("del,ins")).toBeNull();
      expect(
        screen.getByRole("group", { name: "Added content" }),
      ).not.toBeNull();
    },
  );

  it.each([
    ["", "Removed paragraph", 0, 1],
    ["Added paragraph", "", 1, 0],
    ["Same", "Same", 0, 0],
    ["New\n\nSame\n\nTail", "Old\n\nSame\n\nDeleted tail", 1, 1],
  ])(
    "handles empty sources, unchanged content and separated changes",
    (current, previous, additions, deletions) => {
      render(preview(current, previous));
      expect(
        screen.queryAllByRole("group", { name: "Added content" }),
      ).toHaveLength(additions);
      expect(
        screen.queryAllByRole("group", { name: "Removed content" }),
      ).toHaveLength(deletions);
    },
  );

  it.each([
    ["- New\n  - Nested", "- Old\n  - Nested", "list"],
    [
      "| Name | Extra |\n| --- | --- |\n| New | 1 |",
      "| Name |\n| --- |\n| Old |",
      "table",
    ],
    ["| Name |\n| :---: |\n| New |", "| Name |\n| --- |\n| Old |", "table"],
  ])("keeps changed Markdown structures intact", (current, previous, role) => {
    render(preview(current, previous));
    expect(
      within(
        screen.getByRole("group", { name: "Removed content" }),
      ).getAllByRole(role).length,
    ).toBeGreaterThan(0);
    expect(
      within(screen.getByRole("group", { name: "Added content" })).getAllByRole(
        role,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("preserves formatting, link targets and literal inline code in a single paragraph", () => {
    const { container } = render(
      preview(
        "Use **_new_** [guide 2](/guide) with `<v2>` today.",
        "Use **_old_** [guide 1](/guide) with `<v1>` today.",
      ),
    );
    expect(container.querySelector("strong em del")?.textContent).toBe("old");
    expect(container.querySelector("strong em ins")?.textContent).toBe("new");
    const link = container.querySelector('a[href="/guide"]');
    expect(link?.querySelector("del")?.textContent).toBe("1");
    expect(link?.querySelector("ins")?.textContent).toBe("2");
    const code = container.querySelector("code");
    expect(code?.querySelector("del")?.textContent).toBe("1");
    expect(code?.querySelector("ins")?.textContent).toBe("2");
    expect(code?.textContent).toBe("<v12>");
    expect(screen.queryByRole("group", { name: "Removed content" })).toBeNull();
  });

  it("keeps reference links when the definition stays the same", () => {
    const { container } = render(
      preview(
        "Read [**new** guide][doc] now.\n\n[doc]: /manual",
        "Read [**old** guide][doc] now.\n\n[doc]: /manual",
      ),
    );
    expect(
      container.querySelector('a[href="/manual"] strong ins')?.textContent,
    ).toBe("new");
  });

  it("keeps formatting around unchanged text and anchors on the current heading", () => {
    const { container } = render(
      preview("# **Report** `v2`", "# **Report** `v1`"),
    );
    expect(screen.getByRole("heading").id).toBe("report-v2");
    expect(container.querySelector("strong")?.textContent).toBe("Report");
    expect(container.querySelector("code ins")?.textContent).toBe("2");
  });

  it("shows changes outside formatted text inline", () => {
    const { container } = render(
      preview("A **bold** change", "A **bold** edit"),
    );
    expect(container.querySelector("ins")?.textContent).toBe("change");
    expect(container.querySelector("strong")?.textContent).toBe("bold");
  });

  it("preserves the selected source line of an inline quote edit", () => {
    const { container } = render(
      preview("> Unchanged\n> Revised", "> Unchanged\n> Old"),
    );
    expect(
      container.querySelector('blockquote [data-source-line="2"] del')
        ?.textContent,
    ).toBe("Old");
    expect(screen.queryByRole("group", { name: "Removed content" })).toBeNull();
    fireEvent.click(screen.getByText("Revised"));
    expect(screen.getByLabelText("Add comment on line 2")).not.toBeNull();
    const highlight = container.querySelector(
      ".markdown-range-highlight-selection",
    );
    expect(highlight?.getAttribute("data-start-line")).toBe("2");
    expect(highlight?.getAttribute("data-end-line")).toBe("2");
  });

  it("preserves source lines for added quotes when the number of lines changes", () => {
    render(preview("> First\n> Revised", "> First"));
    const removed = screen.getByRole("group", { name: "Removed content" });
    expect(removed.querySelector("[data-source-line]")).toBeNull();
    fireEvent.click(screen.getByText("Revised"));
    expect(screen.getByLabelText("Add comment on line 2")).not.toBeNull();
  });

  it("preserves emphasis across quoted lines and comments on the changed line", () => {
    const { container } = render(
      preview("> **First\n> second 2**", "> **First\n> second 1**"),
    );
    expect(
      container.querySelector('blockquote [data-source-line="2"] strong ins')
        ?.textContent,
    ).toBe("2");
    fireEvent.click(screen.getByText("2"));
    expect(screen.getByLabelText("Add comment on line 2")).not.toBeNull();
  });

  it("highlights formatted cells, empty cells and headers in one commentable table", () => {
    const { container } = render(
      preview(
        "| Job | Delay 2 | Note |\n| --- | --- | --- |\n| Sync | **45 sec** | Ready |\n| Retry | 10 | |",
        "| Job | Delay 1 | Note |\n| --- | --- | --- |\n| Sync | **30 sec** | |\n| Retry | 10 | Old |",
      ),
    );
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(container.querySelector("th ins")?.textContent).toBe("2");
    expect(container.querySelector("td strong del")?.textContent).toBe("30");
    expect(container.querySelector("td strong ins")?.textContent).toBe("45");
    expect(screen.getByText("Ready").tagName).toBe("INS");
    expect(screen.getByText("Old").tagName).toBe("DEL");
    fireEvent.click(screen.getByText("45"));
    expect(screen.getByLabelText("Add comment on line 3")).not.toBeNull();
  });

  it("comments on individual rows of an added table", async () => {
    const onCreateComment = vi.fn(async () => {});
    render(
      <MarkdownPreview
        actions={createCommentActions({ onCreateComment })}
        comments={[]}
        markdown={"| Name |\n| --- |\n| New |\n| Kept |"}
        previousMarkdown={"| Name |\n| --- |\n| Kept |"}
        showHtmlComments
        theme="default"
      />,
    );
    const added = screen.getByRole("group", { name: "Added content" });
    fireEvent.click(within(added).getByRole("cell", { name: "New" }));
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    fireEvent.change(screen.getByRole("textbox", { name: "Comment body" }), {
      target: { value: "Review added row" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(3, "Review added row", 3),
    );
  });

  it("limits list changes to the affected items and keeps their source lines", () => {
    const { container } = render(
      preview(
        "- First\n- New item\n- Third\n- Fourth",
        "- First\n- Old content\n- Third\n- Fourth",
      ),
    );
    const removed = screen.getByRole("group", { name: "Removed content" });
    const added = screen.getByRole("group", { name: "Added content" });
    expect(within(removed).getAllByRole("listitem")).toHaveLength(1);
    expect(within(added).getAllByRole("listitem")).toHaveLength(1);
    expect(removed.textContent?.trim()).toBe("Old content");
    expect(added.textContent?.trim()).toBe("New item");
    expect(screen.getAllByText("First")).toHaveLength(1);
    expect(screen.getAllByText("Third")).toHaveLength(1);
    expect(screen.getByText("Third").closest("ul")).toBe(
      screen.getByText("Fourth").closest("ul"),
    );
    expect(removed.getAttribute("data-previous-source-line")).toBe("2");
    expect(removed.getAttribute("data-previous-source-end-line")).toBe("2");
    expect(container.querySelector('[data-source-line="2"]')?.textContent).toBe(
      "New item",
    );
  });

  it("keeps renumbered ordered items unchanged after an insertion", () => {
    render(
      preview(
        "1. First\n2. Added\n3. Second\n4. Third",
        "1. First\n2. Second\n3. Third",
      ),
    );
    expect(screen.queryByRole("group", { name: "Removed content" })).toBeNull();
    const added = screen.getByRole("group", { name: "Added content" });
    expect(added.textContent?.trim()).toBe("Added");
    expect(within(added).getByRole("list").getAttribute("start")).toBe("2");
    expect(screen.getAllByText("Second")).toHaveLength(1);
    expect(
      screen.getByText("Second").closest("ol")?.getAttribute("start"),
    ).toBe("3");
  });

  it("preserves unchanged list structure when changes are enabled", () => {
    render(preview("- First\n- Second\n- Third", "- First\n- Second\n- Third"));
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("group", { name: "Added content" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Removed content" })).toBeNull();
  });

  it("preserves reference links when their target changes", () => {
    render(
      preview(
        "[Link][target]\n\n[target]: https://new.example",
        "[Link][target]\n\n[target]: https://old.example",
      ),
    );
    const removed = screen.getByRole("group", { name: "Removed content" });
    const added = screen.getByRole("group", { name: "Added content" });
    expect(
      within(removed).getByRole("link", { name: "Link" }).getAttribute("href"),
    ).toBe("https://old.example");
    expect(
      within(added).getByRole("link", { name: "Link" }).getAttribute("href"),
    ).toBe("https://new.example");
  });

  it("highlights two code edits in one block and preserves the current source range", async () => {
    const previous = "```js\nconst a = 30;\nconst b = 40;\n```";
    const current = "```js\nconst a = 45;\nconst b = 60;\n```";
    const { container, rerender } = render(preview(current, previous));
    const code = container.querySelector("pre code");
    expect(container.querySelectorAll("pre")).toHaveLength(1);
    expect(
      [...container.querySelectorAll("pre del")].map((n) => n.textContent),
    ).toEqual(["30", "40"]);
    expect(
      [...container.querySelectorAll("pre ins")].map((n) => n.textContent),
    ).toEqual(["45", "60"]);
    await waitFor(() =>
      expect(code?.querySelector("span[style]")).not.toBeNull(),
    );
    expect(
      code?.closest("[data-source-line]")?.getAttribute("data-source-end-line"),
    ).toBe("4");
    rerender(preview(current));
    expect(container.querySelector("pre")?.textContent).toContain(
      "const a = 45;",
    );
    expect(container.querySelector("pre del, pre ins")).toBeNull();
  });

  it("preserves literal text for added and removed lines in unsupported languages", () => {
    const { container } = render(
      preview(
        "```custom\nunchanged first line\nkeep this line\n<added>\n```",
        "```custom\nunchanged first line\n<removed>\nkeep this line\n```",
      ),
    );
    expect(container.querySelector("pre del")?.textContent).toBe("<removed>");
    expect(container.querySelector("pre ins")?.textContent).toBe("<added>");
    expect(container.querySelector("pre")?.textContent).toBe(
      "unchanged first line\n<removed>\nkeep this line\n<added>",
    );
  });

  it.each([
    ["js", "ts"],
    ["mermaid", "mermaid"],
    ["diff", "diff"],
  ])("keeps %s to %s changes in separate blocks", (previous, current) => {
    render(
      preview(
        "```" + current + "\nvalue = 2\n```",
        "```" + previous + "\nvalue = 1\n```",
      ),
    );
    expect(screen.getByRole("group", { name: "Removed content" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Added content" })).toBeTruthy();
  });

  it("renders adjacent changed fenced code and Mermaid as complete old and new blocks", async () => {
    const current =
      "```js\nconst value = 2;\n```\n\n```mermaid\ngraph TD; A-->C;\n```";
    const previous =
      "```js\nconst value = 1;\n```\n\n```mermaid\ngraph TD; A-->B;\n```";
    const { container } = render(preview(current, previous));
    expect(
      screen.getAllByRole("group", { name: "Removed content" }),
    ).toHaveLength(2);
    expect(
      screen.getAllByRole("group", { name: "Added content" }),
    ).toHaveLength(2);
    await waitFor(() =>
      expect(container.textContent).toContain("const value = 2;"),
    );
    expect(
      [...container.querySelectorAll("pre.mermaid")].map(
        (node) => node.textContent,
      ),
    ).toEqual(["graph TD; A-->B;", "graph TD; A-->C;"]);
  });

  it.each([
    ["", false],
    ["# Title\n\nContext\n\n", false],
    ["# Title\n\nContext\n\n", true],
  ] as const)(
    "preserves an unfinished comment with context %j and initial changes %j",
    (prefix, enabled) => {
      const markdown = `${prefix}New text\n\nFollowing context`;
      const previousMarkdown = `${prefix}Old text\n\nFollowing context`;
      const line = prefix.split("\n").length;
      const { container, rerender } = render(
        preview(markdown, enabled ? previousMarkdown : undefined),
      );
      fireEvent.click(
        container.querySelector(`[data-source-line="${line}"] p`)!,
      );
      fireEvent.click(screen.getByLabelText(`Add comment on line ${line}`));
      fireEvent.change(screen.getByRole("textbox", { name: "Comment body" }), {
        target: { value: "Unfinished review" },
      });
      rerender(preview(markdown, enabled ? undefined : previousMarkdown));
      expect(
        (
          screen.getByRole("textbox", {
            name: "Comment body",
          }) as HTMLTextAreaElement
        ).value,
      ).toBe("Unfinished review");
      rerender(preview(markdown, enabled ? previousMarkdown : undefined));
      expect(
        (
          screen.getByRole("textbox", {
            name: "Comment body",
          }) as HTMLTextAreaElement
        ).value,
      ).toBe("Unfinished review");
    },
  );

  it("highlights a continuous selection across additions as one range", () => {
    const markdown = "# Title\n\nFirst addition\n\nSecond addition\n\nEnd";
    const { container, rerender } = render(preview(markdown, "# Title\n\nEnd"));
    fireEvent.mouseOver(screen.getByText("First addition"));
    expect(
      container
        .querySelector(".markdown-range-highlight-hover")
        ?.getAttribute("data-start-line"),
    ).toBe("3");
    fireEvent.click(screen.getByRole("heading", { name: "Title" }));
    fireEvent.click(screen.getByText("End"), { shiftKey: true });

    const highlights = () =>
      container.querySelectorAll<HTMLElement>(
        ".markdown-range-highlight-selection",
      );
    expect(highlights()).toHaveLength(1);
    expect(
      container.querySelector(".markdown-range-highlight-hover"),
    ).toBeNull();
    expect(highlights()[0].dataset.startLine).toBe("1");
    expect(highlights()[0].dataset.endLine).toBe("7");
    expect(screen.getByLabelText("Add comment on lines 1-7")).not.toBeNull();

    rerender(preview(markdown, "# Title\n\nRemoved text\n\nEnd"));
    expect(highlights()).toHaveLength(2);
    rerender(preview(markdown));
    expect(highlights()).toHaveLength(1);
  });

  it("renders old agent metadata safely and preserves current body line numbers", () => {
    const { container } = render(
      preview(
        "---\nname: New\n---\n\nBody",
        "---\nname: Old\n---\n\nBody",
        "SKILL.md",
      ),
    );
    expect(
      within(screen.getByRole("group", { name: "Removed content" })).getByText(
        "Old",
      ),
    ).not.toBeNull();
    expect(
      within(screen.getByRole("group", { name: "Added content" })).getByText(
        "New",
      ),
    ).not.toBeNull();
    expect(container.querySelector('[data-source-line="5"]')?.textContent).toBe(
      "Body",
    );
  });

  it("keeps comments attached to current lines and allows commenting on additions", async () => {
    const onCreateComment = vi.fn(async () => {});
    const { container } = render(
      <MarkdownPreview
        actions={createCommentActions({ onCreateComment })}
        comments={[
          createComment({
            id: 1,
            startLine: 3,
            endLine: 3,
            body: "Existing comment",
          }) as ActiveComment,
          createComment({
            id: 2,
            state: "stale",
            startLine: 3,
            endLine: 3,
            sourceText: "Old text",
            body: "Comment on old text",
            replies: [
              {
                id: 1,
                author: { type: "human" },
                body: "Previous reply",
                createdAt: "2026-06-05T00:00:00.000Z",
                updatedAt: "2026-06-05T00:00:00.000Z",
              },
            ],
          }) as UnresolvedComment,
        ]}
        markdown={"# Title\n\nNew text"}
        previousMarkdown={"# Title\n\nOld text"}
        showHtmlComments
        theme="default"
      />,
    );
    expect(screen.getByText("Existing comment")).not.toBeNull();
    const removed = screen.getByRole("group", { name: "Removed content" });
    const stale = screen.getByText("Comment on old text").closest("article")!;
    expect(
      stale.closest("[data-margin-card]")?.getAttribute("data-margin-card"),
    ).toBe("previous-3");
    fireEvent.click(within(stale).getByRole("button", { name: "1 reply" }));
    expect(within(stale).getByText("Previous reply")).not.toBeNull();
    expect(
      screen
        .getByText("Existing comment")
        .closest("[data-margin-card]")
        ?.getAttribute("data-margin-card"),
    ).toBe("current-3");
    fireEvent.click(within(removed).getByText("Old text"));
    expect(screen.queryByLabelText(/Add comment on/)).toBeNull();
    fireEvent.click(container.querySelector('[data-source-line="3"] p')!);
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    fireEvent.change(screen.getByRole("textbox", { name: "Comment body" }), {
      target: { value: "Review addition" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(3, "Review addition", 3),
    );
  });
});

it.each([
  ["First\nsecond\nthird\nTarget\n\nOther", 4, 1],
  ["~~~js\na\nb\nc\nd\n~~~\n\nOther", 5, 1],
  ["> Quote\n> abc\n> def\n>\n> Target\n\nOther", 5, 5],
  ["- Item\n\n  > Quote\n  >\n  > Target\n\nOther", 5, 5],
] as const)(
  "renders one thread inside the block containing its source in %j",
  (markdown, line, anchor) => {
    const comment = createComment({
      startLine: line,
      endLine: line,
      body: "Check this",
    });
    if (comment.state !== "active") throw new Error("Expected active comment");
    const { container } = render(
      <MarkdownPreview
        actions={createCommentActions()}
        comments={[comment]}
        inlineComments
        markdown={markdown}
        showHtmlComments
        theme="default"
      />,
    );
    expect(screen.getAllByText("Check this")).toHaveLength(1);
    expect(
      container
        .querySelector(".comment-thread")
        ?.closest(".commentable-block")
        ?.getAttribute("data-source-line"),
    ).toBe(String(anchor));
  },
);

it.each([
  ["Target\n\nLast", 1],
  ["Intro\n\nFirst\n\nTarget\n\nLast", 5],
  ["First\n\nChanged\n\nLast", undefined],
  ["First\n\nTarget\n\nTarget", undefined],
] as const)(
  "preserves a draft without posting to a reused position in %j",
  async (markdown, line) => {
    const onCreateComment = vi.fn(async () => {});
    const view = (text: string) => (
      <MarkdownPreview
        actions={createCommentActions({ onCreateComment })}
        comments={[]}
        markdown={text}
        showHtmlComments
        theme="default"
      />
    );
    const { rerender } = render(view("First\n\nTarget\n\nLast"));
    fireEvent.click(screen.getByText("Target"));
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    fireEvent.change(screen.getByLabelText("Comment body"), {
      target: { value: "Unsent" },
    });
    rerender(view(markdown));
    expect(screen.getByDisplayValue("Unsent")).toBeTruthy();
    if (line === undefined) {
      expect(screen.queryByLabelText("Comment body")).toBeNull();
      expect(screen.getByLabelText("Unplaced comment draft")).toBeTruthy();
      expect(onCreateComment).not.toHaveBeenCalled();
    } else {
      fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
      await waitFor(() =>
        expect(onCreateComment).toHaveBeenCalledWith(line, "Unsent", line),
      );
    }
  },
);

it.each([
  ['> [target]: /first\n>   "Title"\n\n[target]: /shadowed', "/first"],
  ['[target]: /first "Title"\n\n> [target]: /shadowed', "/first"],
])(
  "keeps document-order reference precedence in both revisions: %s",
  (definitions, url) => {
    render(
      preview(
        "[**Added**][target]\n\n" + definitions,
        "[Removed][target]\n\n" + definitions,
      ),
    );
    for (const name of ["Removed", "Added"]) {
      const link = screen.getByRole("link", { name });
      expect(link.getAttribute("href")).toBe(url);
      expect(link.getAttribute("title")).toBe("Title");
    }
  },
);
