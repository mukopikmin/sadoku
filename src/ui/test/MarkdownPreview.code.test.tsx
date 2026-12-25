import { afterEach, describe, expect, it, vi } from "vitest";
import { toaster } from "../components/ui/toaster";
import { MarkdownPreview } from "../pages/markdown/MarkdownPreview";
import { initializeMermaid } from "../markdown/mermaid";
import {
  createCommentActions,
  fireEvent,
  screen,
  waitFor,
  within,
} from "./testUtils";
import { renderMarkdown } from "./markdownPreviewTestUtils";

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));

afterEach(() => {
  vi.mocked(initializeMermaid).mockReset();
  toaster.remove();
  vi.unstubAllGlobals();
});

describe("MarkdownPreview code and Mermaid", () => {
  it.each([
    ["ts", "const value = 1;"],
    ["mermaid", "graph TD; A --> B"],
  ])(
    "creates comments for the full %s fence range",
    async (language, source) => {
      const onCreateComment = vi.fn(async () => {});
      const { container } = renderMarkdown(
        `\`\`\`${language}\n${source}\n\`\`\`\n`,
        [],
        { onCreateComment },
      );
      const block = container.querySelector('[data-source-line="1"]')!;
      expect(block.getAttribute("data-source-end-line")).toBe("3");
      expect(block.querySelector("pre")?.textContent).toContain(source);
      if (language === "ts") {
        await waitFor(() => {
          expect(
            block.querySelector("code.language-ts span[style]"),
          ).not.toBeNull();
        });
      }
      fireEvent.click(block.querySelector("pre")!);
      fireEvent.click(screen.getByLabelText("Add comment on lines 1-3"));
      expect(screen.getByText(/Commenting on lines 1-3/)).not.toBeNull();
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "Review this code block." },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
      await waitFor(() =>
        expect(onCreateComment).toHaveBeenCalledWith(
          1,
          "Review this code block.",
          3,
        ),
      );
    },
  );
  it("shows the declared language in each fenced code header", () => {
    const { container } = renderMarkdown(`\`\`\`typescript
const longName = true;
\`\`\`

\`\`\`ts
const shortName = true;
\`\`\`

\`\`\`
plain text
\`\`\`
`);

    const labels = [
      ...container.querySelectorAll("[data-code-language-label]"),
    ];
    expect(labels.map((label) => label.textContent)).toEqual([
      "TypeScript",
      "TypeScript",
    ]);
    expect(
      labels.map(
        (label) => label.querySelector('svg[aria-hidden="true"]') !== null,
      ),
    ).toEqual([true, true]);
    expect(container.querySelector("code.language-plaintext")).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: "Zoom Mermaid diagram" }),
    ).toBeNull();
  });

  it("highlights Kotlin code fences", async () => {
    const { container } = renderMarkdown(`\`\`\`kotlin
fun main() {
    println("Hello")
}
\`\`\`
`);

    const code = container.querySelector("code.language-kotlin")!;
    expect(code.parentElement?.tagName).toBe("PRE");
    await waitFor(() => {
      expect(code.querySelector("span[style]")?.textContent).toContain("fun");
    });
    expect(code.textContent).toContain('println("Hello")');
  });

  it("omits hunk headers from the diff preview and keeps them in raw Markdown", async () => {
    const markdown = [
      "```diff",
      "@@ -1,2 +1,2 @@ 設定",
      " 共通の設定",
      "-旧設定",
      "+新設定",
      "@@ -10 +10 @@",
      "-@@ -1 +1 @@",
      "+@@ -2 +2 @@",
      "```",
    ].join("\n");
    const { container } = renderMarkdown(markdown);
    const code = container.querySelector("code.language-diff");
    await waitFor(() =>
      expect(code?.textContent).toBe(
        " 共通の設定\n-旧設定\n+新設定\n-@@ -1 +1 @@\n+@@ -2 +2 @@",
      ),
    );

    fireEvent.click(code!);
    fireEvent.click(screen.getByLabelText("View raw Markdown for lines 1-9"));
    const dialog = await screen.findByRole("dialog", {
      name: "Raw Markdown — lines 1-9",
    });
    expect(dialog.querySelector("pre code")?.textContent).toBe(markdown);
  });

  it("highlights and copies the selected raw Markdown, with a retry on failure", async () => {
    const writeText = vi.fn(async () => {});
    writeText.mockRejectedValueOnce(new Error("Clipboard unavailable."));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });

    const source =
      "  Paragraph with **formatting** and `<mark> &amp;`.  \r\ncontinued.  ";
    const { container } = renderMarkdown(
      `# Title\r\n\r\n${source}\r\n\r\n## Next section`,
    );

    fireEvent.click(container.querySelector(".commentable-content p")!);
    const rawMarkdownButton = screen.getByLabelText(
      "View raw Markdown for lines 3-4",
    );

    fireEvent.click(rawMarkdownButton);

    const dialog = await screen.findByRole("dialog", {
      name: "Raw Markdown — lines 3-4",
    });
    const sourceBlock = within(dialog).getByRole("group", {
      name: "Markdown source",
    });
    const code = sourceBlock.querySelector("pre code")!;
    await waitFor(() => {
      const tokens = Array.from(code.querySelectorAll("span[style]"));
      expect(tokens.map((token) => token.textContent)).toContain(
        "**formatting**",
      );
    });
    expect(code.textContent).toBe(source);
    expect(code.querySelector("mark")).toBeNull();

    const copyButton = within(sourceBlock).getByRole("button", {
      name: "Copy Markdown",
    });
    fireEvent.click(copyButton);
    expect(
      await screen.findByText("Could not copy raw Markdown"),
    ).not.toBeNull();
    fireEvent.click(copyButton);
    expect(await screen.findByText("Raw Markdown copied")).not.toBeNull();
    expect(writeText.mock.calls).toEqual([[source], [source]]);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Raw Markdown — lines 3-4",
        }),
      ).toBeNull(),
    );
  });

  it("shows action tooltips on hover and keyboard focus without native titles", async () => {
    const { container } = renderMarkdown("Paragraph\n");

    fireEvent.click(container.querySelector(".commentable-content p")!);
    const addCommentButton = screen.getByLabelText("Add comment on line 1");
    const rawMarkdownButton = screen.getByLabelText(
      "View raw Markdown for line 1",
    );

    expect(addCommentButton.getAttribute("title")).toBeNull();
    expect(rawMarkdownButton.getAttribute("title")).toBeNull();

    fireEvent.pointerMove(addCommentButton);
    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "Add comment on line 1",
    );

    fireEvent.pointerLeave(addCommentButton);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    fireEvent.keyDown(document, { key: "Tab" });
    rawMarkdownButton.focus();
    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "View raw Markdown for line 1",
    );

    fireEvent.click(rawMarkdownButton);
    expect(
      await screen.findByRole("dialog", {
        name: "Raw Markdown — line 1",
      }),
    ).not.toBeNull();
  });

  it("preserves indented code as literal text inside a code block", () => {
    const { container } = renderMarkdown(`    const indented = "<escaped>";
    console.log(indented);
`);

    const code = container.querySelector("pre code");

    expect(code?.textContent).toBe(
      'const indented = "<escaped>";\nconsole.log(indented);',
    );
    expect(code?.querySelector("escaped")).toBeNull();
  });

  it("renders mermaid code fences for browser-side diagrams", () => {
    const { container } = renderMarkdown(`\`\`\`mermaid
graph TD
  A --> B
\`\`\`
`);

    const mermaid = container.querySelector(".mermaid-container pre.mermaid");
    expect(mermaid).not.toBeNull();
    expect(mermaid?.textContent).toBe("graph TD\n  A --> B");
    expect(container.querySelector("[data-code-language-label]")).toBeNull();
    const zoomButton = screen.getByRole("button", {
      name: "Zoom Mermaid diagram",
    });
    expect(zoomButton).not.toBeNull();
    expect(zoomButton.getAttribute("title")).toBeNull();
  });

  it("reruns mermaid rendering after the Markdown replaces diagram nodes", async () => {
    const initializedSources: (string | null | undefined)[] = [];
    vi.mocked(initializeMermaid).mockImplementation(async () => {
      initializedSources.push(document.querySelector(".mermaid")?.textContent);
    });
    const { container, rerender } = renderMarkdown(`\`\`\`mermaid
graph TD
  A --> B
\`\`\`
`);

    await waitFor(() => expect(initializeMermaid).toHaveBeenCalledTimes(1));
    expect(initializedSources).toEqual(["graph TD\n  A --> B"]);

    rerender(
      <MarkdownPreview
        actions={createCommentActions()}
        comments={[]}
        markdown={`\`\`\`mermaid
graph LR
  C --> D
\`\`\`
`}
        showHtmlComments
        theme="default"
      />,
    );

    await waitFor(() => expect(initializeMermaid).toHaveBeenCalledTimes(2));
    const updatedNode = container.querySelector(".mermaid");
    expect(updatedNode?.textContent).toBe("graph LR\n  C --> D");
    expect(initializedSources).toEqual([
      "graph TD\n  A --> B",
      "graph LR\n  C --> D",
    ]);
    expect(initializeMermaid).toHaveBeenLastCalledWith({ theme: "default" });
  });

  it("renders longer code fences without treating nested shorter fences as blocks", async () => {
    const { container } = renderMarkdown(`\`\`\`\`md
\`\`\`mermaid
graph TD
  A --> B
\`\`\`
\`\`\`\`
`);

    await waitFor(() => {
      expect(
        container.querySelector("code.language-md span[style]"),
      ).not.toBeNull();
    });
    expect(container.textContent).toContain("```mermaid");
    expect(container.textContent).toContain("A --> B");
  });
});
