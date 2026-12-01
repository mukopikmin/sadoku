import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownPreview } from "../pages/markdown/MarkdownPreview";
import { initializeMermaid } from "../markdown/mermaid";
import {
  createCommentActions,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";
import { mockRect, renderMarkdown } from "./markdownPreviewTestUtils";

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));

afterEach(() => vi.mocked(initializeMermaid).mockReset());

describe("MarkdownPreview heading navigation", () => {
  it("opens the table of contents for document headings", async () => {
    renderMarkdown("# Only heading");

    const trigger = screen.getByRole("button", { name: "Table of contents" });
    expect(trigger.textContent).toBe("");
    expect(trigger.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    fireEvent.pointerEnter(trigger);
    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "Table of contents",
    );
    fireEvent.pointerLeave(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(
      screen.queryByRole("navigation", { name: "Table of contents" }),
    ).toBeNull();

    fireEvent.click(trigger);
    await waitFor(() =>
      expect(trigger.getAttribute("aria-expanded")).toBe("true"),
    );
    const navigation = screen.getByRole("navigation", {
      name: "Table of contents",
    });
    expect(
      screen
        .getByRole("dialog", { name: "Table of contents" })
        .getAttribute("aria-modal"),
    ).toBe("true");
    expect(
      within(navigation).getByRole("treeitem", { name: "Only heading" }),
    ).not.toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Close table of contents" }),
    );
    await waitFor(() =>
      expect(trigger.getAttribute("aria-expanded")).toBe("false"),
    );
  });

  it("shows an empty table of contents for Markdown without headings", async () => {
    renderMarkdown("A paragraph without headings.");

    fireEvent.click(screen.getByRole("button", { name: "Table of contents" }));
    expect(await screen.findByText("No headings")).not.toBeNull();
  });

  it("links nested, duplicate, Japanese, and decorated headings to their rendered IDs", async () => {
    renderMarkdown(`# Title!

## Title!

### 日本語

###### **Rich** \`Heading\`
`);
    fireEvent.click(screen.getByRole("button", { name: "Table of contents" }));

    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Table of contents", hidden: true })
          .getAttribute("aria-expanded"),
      ).toBe("true"),
    );
    const tree = screen.getByRole("tree", { name: "Table of contents" });
    const nodes = within(tree).getAllByRole("treeitem");
    expect(nodes).toHaveLength(4);
    expect(nodes.map((node) => node.getAttribute("aria-level"))).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    const labels = ["Title!", "Title!", "日本語", "Rich Heading"];
    labels.forEach((label, index) =>
      expect(within(tree).getAllByRole("treeitem", { name: label })).toContain(
        nodes[index],
      ),
    );
    ["title", "title-1", "日本語", "rich-heading"].forEach((id) =>
      expect(document.getElementById(id)).not.toBeNull(),
    );
  });

  it("closes the table of contents after a link updates the hash and scrolls", async () => {
    globalThis.history.replaceState(null, "", "/docs/readme");
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const header = document.createElement("header");
    header.getBoundingClientRect = () => mockRect(0, 72);
    document.body.append(header);
    renderMarkdown("# First\n\n## Target");

    const trigger = screen.getByRole("button", { name: "Table of contents" });
    fireEvent.click(trigger);
    const navigation = await screen.findByRole("navigation", {
      name: "Table of contents",
    });
    const target = within(navigation).getByRole("treeitem", { name: "Target" });
    fireEvent.click(target);

    await waitFor(() => expect(globalThis.location.hash).toBe("#target"));
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
    expect(scrollIntoView.mock.instances[0]).toBe(
      screen.getByRole("heading", { name: "Target" }),
    );
    await waitFor(() =>
      expect(trigger.getAttribute("aria-expanded")).toBe("false"),
    );
    expect(
      screen.queryByPlaceholderText("Write a GitHub PR comment..."),
    ).toBeNull();
    header.remove();
  });

  it("renders stable heading anchor links", () => {
    const { container } = renderMarkdown(`# Title!

## Title!

### **Rich** \`Heading\`

#### Before ~~removed~~ after
`);

    expect(
      container.querySelector("h1#title a.heading-anchor")?.textContent,
    ).toBe("Title!");
    expect(
      container
        .querySelector("h1#title a.heading-anchor")
        ?.getAttribute("target"),
    ).toBeNull();
    expect(
      container.querySelector("h2#title-1 a.heading-anchor")?.textContent,
    ).toBe("Title!");
    expect(
      container.querySelector("h3#rich-heading a.heading-anchor")?.textContent,
    ).toBe("Rich Heading");
    const decoratedAnchor = container.querySelector(
      "h4#before-removed-after a.heading-anchor",
    );
    expect(decoratedAnchor?.textContent).toBe("Before removed after");
    expect(decoratedAnchor?.querySelector("del")?.textContent).toBe("removed");
  });

  it.each([
    ["# Heading text", "Heading text"],
    ["# **Heading** text", "Heading"],
    ["# `Heading` text", "Heading"],
    ["# `Heading text`", "Heading text"],
  ])(
    "preserves selected heading text in %s without following its permalink or selecting a comment line",
    (markdown, targetText) => {
      globalThis.history.replaceState(null, "", "/docs/readme");
      renderMarkdown(markdown);
      const heading = within(
        screen.getByRole("heading", { name: "Heading text" }),
      );
      const anchor = heading.getByRole("link");
      const target = heading.getByText(targetText);
      expect(anchor.draggable).toBe(false);
      expect(getComputedStyle(anchor).userSelect).toBe("text");

      const range = document.createRange();
      const text = target.firstChild;
      if (!(text instanceof Text)) throw new Error("Expected heading text");
      range.setStart(text, 1);
      range.setEnd(text, 4);
      const selection = globalThis.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);

      expect(fireEvent.click(target)).toBe(false);
      expect(selection.toString()).toBe("ead");
      expect(globalThis.location.hash).toBe("");
      expect(screen.queryByLabelText("Add comment on line 1")).toBeNull();

      selection.removeAllRanges();
      fireEvent.click(anchor);
      expect(screen.getByLabelText("Add comment on line 1")).not.toBeNull();
    },
  );

  it("updates the URL for the selected unique heading without offering links for regular blocks", async () => {
    globalThis.history.replaceState(null, "", "/docs/readme?mode=review");
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    renderMarkdown(`# Title

Paragraph

## Title
`);

    fireEvent.click(screen.getByText("Paragraph"));
    expect(screen.queryByLabelText("Update URL with heading link")).toBeNull();

    fireEvent.click(screen.getByRole("heading", { level: 2, name: "Title" }));
    const headingLinkButton = screen.getByLabelText(
      "Update URL with heading link",
    );
    expect(headingLinkButton.closest(".comment-line-gutter")).not.toBeNull();
    expect(headingLinkButton.getAttribute("title")).toBeNull();

    fireEvent.click(headingLinkButton);
    await waitFor(() =>
      expect(globalThis.location.href).toBe(
        `${globalThis.location.origin}/docs/readme?mode=review#title-1`,
      ),
    );
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
    expect(
      screen.queryByPlaceholderText("Write a GitHub PR comment..."),
    ).toBeNull();
  });

  it("scrolls to encoded headings on initial load and later hash changes", () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const header = document.createElement("header");
    header.getBoundingClientRect = () => mockRect(0, 72);
    document.body.append(header);
    globalThis.history.replaceState(null, "", "/#%E6%97%A5%E6%9C%AC%E8%AA%9E");
    renderMarkdown(`# 日本語

## Next
`);

    const japaneseHeading = screen.getByRole("heading", { name: "日本語" });
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(scrollIntoView.mock.instances[0]).toBe(japaneseHeading);

    scrollIntoView.mockClear();
    globalThis.history.replaceState(null, "", "/#next");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(scrollIntoView.mock.instances[0]).toBe(
      screen.getByRole("heading", { name: "Next" }),
    );

    scrollIntoView.mockClear();
    globalThis.history.replaceState(null, "", "/#missing");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(scrollIntoView).not.toHaveBeenCalled();

    globalThis.history.replaceState(null, "", "/#%E0%A4%A");
    expect(() =>
      fireEvent(window, new HashChangeEvent("hashchange")),
    ).not.toThrow();
    expect(scrollIntoView).not.toHaveBeenCalled();
    header.remove();
  });

  it("scrolls to a hashed heading created by a Markdown update", () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    globalThis.history.replaceState(null, "", "/#later");
    const actions = createCommentActions();
    const result = render(
      <MarkdownPreview
        actions={actions}
        comments={[]}
        markdown="Before"
        showHtmlComments
        theme="default"
      />,
    );
    expect(scrollIntoView).not.toHaveBeenCalled();

    result.rerender(
      <MarkdownPreview
        actions={actions}
        comments={[]}
        markdown="# Later"
        showHtmlComments
        theme="default"
      />,
    );
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(scrollIntoView.mock.instances[0]).toBe(
      screen.getByRole("heading", { name: "Later" }),
    );
  });

  it("does not wrap headings that contain links in a permalink", () => {
    const { container } = renderMarkdown(
      "## Terraform Cloud の Sentinel Policy Override を承認行為とする([BOADR-315](https://app.notion.com/p/368ee7728c57806c8a5ad4043597c6b5) で検討した案)",
    );

    const heading = container.querySelector("h2");
    expect(heading).not.toBeNull();
    expect(heading?.textContent).toBe(
      "Terraform Cloud の Sentinel Policy Override を承認行為とする(BOADR-315 で検討した案)",
    );
    expect(heading?.querySelector("a")?.getAttribute("href")).toBe(
      "https://app.notion.com/p/368ee7728c57806c8a5ad4043597c6b5",
    );
    expect(heading?.querySelector("a a")).toBeNull();
    expect(heading?.querySelector("a.heading-anchor")).toBeNull();
  });
});
