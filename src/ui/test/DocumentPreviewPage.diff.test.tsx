import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toaster } from "../components/ui/toaster";
import { DocumentPreviewPage } from "../pages/DocumentPreviewPage";
import {
  cleanup,
  createComment,
  createCommentActions,
  createCommentReply,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";

const suggestionDocumentId = 3;
const suggestionCommentId = 4;
const replacement = "New first line\nNew second line  ";
const suggestion = `\`\`\`suggest\n${replacement}\n\`\`\``;
const replySuggestion = "```suggest\nNew reply\n```";

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));
vi.mock("../hooks/useComments", () => ({
  useCommentsQuery: (documentId?: number) => ({
    data: {
      comments:
        documentId === suggestionDocumentId
          ? [
              createComment({
                id: suggestionCommentId,
                body: suggestion,
                replies: [createCommentReply({ body: replySuggestion })],
              }),
            ]
          : [
              createComment({
                state: "stale",
                startLine: 1,
                endLine: 1,
                sourceText: "Old text",
                body: "Deleted text review",
              }),
              createComment({
                id: 2,
                state: "resolved",
                startLine: 1,
                endLine: 1,
                sourceText: "Old text",
                body: "Resolved review",
              }),
            ],
    },
  }),
  useCommentActions: () => createCommentActions(),
}));
const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  if (originalScrollIntoView) {
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  } else {
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  }
});

const page = (
  previousMarkdown?: string,
  view: "preview" | "comments" = "preview",
  markdown = "New text",
  canRestore = false,
  documentId = 1,
  fileUrl = "file:///doc.md",
) => (
  <DocumentPreviewPage
    document={{
      canRestore,
      deleted: false,
      fileUrl,
      markdown,
      previousMarkdown,
      title: "doc.md",
      tags: [],
    }}
    documentId={documentId}
    documentNavigationInHeader={false}
    memoryCount={0}
    onChangeView={() => {}}
    onOpenInstructions={() => {}}
    onOpenMemories={() => {}}
    onOpenTags={() => {}}
    onSelectDocument={() => {}}
    onSelectDocuments={() => {}}
    settings={{
      codeWrap: "scroll",
      excludedDirectories: [],
      fontScale: 1,
      showHighlightBoundaries: false,
      markdownExtensions: [".md"],
      maxDepth: 2,
      maxFiles: 20,
      showHtmlComments: true,
      wideLayout: false,
      wideTables: false,
      inlineComments: false,
      theme: "light",
    }}
    staleComments={[]}
    unresolvedCommentCount={0}
    view={view}
  />
);

describe("copying the document body", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    toaster.remove();
  });

  it("copies the current Markdown from above the preview and allows retrying", async () => {
    const writeText = vi.fn(async () => {});
    writeText.mockRejectedValueOnce(new Error("Clipboard unavailable"));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { rerender } = render(page(undefined, "preview", ""));

    const emptyCopyBody = screen.getByRole("button", { name: "Copy body" });
    expect(emptyCopyBody).toHaveProperty("disabled", true);
    fireEvent.click(emptyCopyBody);
    expect(writeText).not.toHaveBeenCalled();

    const markdown = "# Introduction\r\n\r\n**Body**\r\n<!-- hidden -->\r\n";
    rerender(page(undefined, "preview", markdown));
    const copyBody = within(screen.getByRole("main")).getByRole("button", {
      name: "Copy body",
    });
    expect(
      copyBody.compareDocumentPosition(
        screen.getByRole("heading", { name: "Introduction" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(
        screen.getByRole("dialog", { name: "Document actions" }),
      ).queryByRole("button", { name: "Copy body" }),
    ).toBeNull();

    fireEvent.click(copyBody);
    expect(await screen.findByText("Could not copy body")).toBeTruthy();
    expect(screen.queryByText("Body copied")).toBeNull();

    fireEvent.click(copyBody);
    expect(await screen.findByText("Body copied")).toBeTruthy();
    expect(writeText.mock.calls).toEqual([[markdown], [markdown]]);

    rerender(page(undefined, "comments", markdown));
    expect(screen.queryByRole("button", { name: "Copy body" })).toBeNull();
  });
});

describe("applying review suggestions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    toaster.remove();
  });

  it.each([
    ["comment", replacement],
    ["reply", "New reply"],
  ])(
    "shows the %s suggestion outcome in a toast and confirms retries",
    async (where, text) => {
      const requests: unknown[] = [];
      vi.stubGlobal(
        "fetch",
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const request = new Request(input, init);
          expect(new URL(request.url).pathname).toBe(
            "/sadoku.preview.v1.PreviewService/ApplySuggestion",
          );
          requests.push(await request.json());
          if (requests.length === 1) {
            return Response.json(
              { code: "aborted", message: "The commented text has changed." },
              { status: 409 },
            );
          }
          return Response.json({ relativePath: "doc.md" });
        },
      );

      render(
        page(undefined, "comments", "New text", true, suggestionDocumentId),
      );
      const button = () =>
        where === "reply"
          ? within(screen.getByRole("article", { name: "Reply" })).getByRole(
              "button",
              { name: "Apply suggestion" },
            )
          : screen.getAllByRole("button", { name: "Apply suggestion" })[0];
      fireEvent.click(button());
      const dialog = () =>
        screen.findByRole("alertdialog", { name: "Apply suggestion?" });
      fireEvent.click(
        within(await dialog()).getByRole("button", { name: "Cancel" }),
      );
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(requests).toEqual([]);

      fireEvent.click(button());
      const confirm = async () =>
        within(await dialog()).getByRole("button", {
          name: "Apply suggestion",
        });
      expect(requests).toEqual([]);
      fireEvent.click(await confirm());
      expect(
        await screen.findByText("Could not apply suggestion"),
      ).not.toBeNull();
      expect(
        screen.getByText("The commented text has changed."),
      ).not.toBeNull();
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(requests).toHaveLength(1);

      fireEvent.click(button());
      fireEvent.click(await confirm());
      expect(
        await screen.findByText("Updated doc.md and resolved the comment."),
      ).not.toBeNull();
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      const request = {
        documentId: String(suggestionDocumentId),
        commentId: String(suggestionCommentId),
        replacement: text,
      };
      expect(requests).toEqual([request, request]);
    },
  );

  it("keeps suggestions read-only in the document body and remote comments", () => {
    const { rerender } = render(page(undefined, "preview", suggestion, true));
    expect(
      screen.queryByRole("button", { name: "Apply suggestion" }),
    ).toBeNull();
    rerender(
      page(undefined, "comments", "New text", false, suggestionDocumentId),
    );
    expect(
      screen.queryByRole("button", { name: "Apply suggestion" }),
    ).toBeNull();
  });
});

describe("document changes option", () => {
  it("uses the local document image route in the preview and in removed content", () => {
    const previous = "![Old screenshot](./image/old.png)";
    const current =
      "![Screenshot](./image/current%20screen.png) ![Remote](https://example.com/image.png)";
    const { rerender } = render(page(previous, "preview", current));

    const image = screen.getByRole("img", { name: "Screenshot" });
    const src = new URL(image.getAttribute("src") ?? "", window.location.href);
    expect(src.pathname).toBe("/__sadoku/documents/1/image");
    expect(src.searchParams.get("path")).toBe("./image/current%20screen.png");
    expect(
      screen.getByRole("img", { name: "Remote" }).getAttribute("src"),
    ).toBe("https://example.com/image.png");

    fireEvent.click(
      screen.getByRole("button", { name: "Changes since previous snapshot" }),
    );
    const old = screen.getByRole("img", { name: "Old screenshot" });
    const oldSrc = new URL(old.getAttribute("src") ?? "", window.location.href);
    expect(oldSrc.pathname).toBe(src.pathname);
    expect(oldSrc.searchParams.get("path")).toBe("./image/old.png");

    rerender(
      page(
        undefined,
        "preview",
        current,
        false,
        1,
        "https://example.com/doc.md",
      ),
    );
    expect(
      screen.getByRole("img", { name: "Screenshot" }).getAttribute("src"),
    ).toBe("./image/current%20screen.png");
  });

  it("navigates visible deleted comments and removes navigation in the comment view", async () => {
    const { container, rerender } = render(page("Old text"));
    expect(screen.queryByText("Deleted text review")).toBeNull();
    expect(
      screen.queryByRole("group", { name: "Comment navigation" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Changes since previous snapshot" }),
    );
    const next = await screen.findByRole("button", {
      name: "Next comment location",
    });
    expect(
      within(screen.getByRole("complementary", { name: "Comments" })).getByText(
        "Deleted text review",
      ),
    ).not.toBeNull();
    expect(screen.queryByText("Resolved review")).toBeNull();
    expect(next.hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("img", { name: "Comments" }).textContent).toBe("");
    const actionBar = screen.getByRole("dialog", { name: "Document actions" });
    expect(
      within(
        within(actionBar).getByRole("group", { name: "Comment navigation" }),
      ).getAllByRole("button"),
    ).toHaveLength(2);
    fireEvent.click(next);
    expect(
      screen
        .getByRole("img", { name: "Comments" })
        .getAttribute("aria-description"),
    ).toBe("Comment location 1 of 1");
    const target = container.querySelector<HTMLElement>(
      "[data-comment-navigation-current]",
    );
    expect(
      document.getElementById(target?.getAttribute("aria-controls") ?? "")
        ?.textContent,
    ).toContain("Deleted text review");
    expect(target?.scrollIntoView).toHaveBeenCalledWith({
      block: "start",
      behavior: "instant",
    });
    expect(next.hasAttribute("disabled")).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "Previous comment location" })
        .hasAttribute("disabled"),
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Changes since previous snapshot" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("group", { name: "Comment navigation" }),
      ).toBeNull(),
    );
    rerender(page("Old text", "comments"));
    expect(
      screen.queryByRole("group", { name: "Comment navigation" }),
    ).toBeNull();
    rerender(page("Old text"));
    expect(
      screen.queryByRole("group", { name: "Comment navigation" }),
    ).toBeNull();
  });

  it("passes stale comments to the removed content when changes are shown", () => {
    render(page("Old text"));
    expect(screen.queryByText("Deleted text review")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Changes since previous snapshot" }),
    );
    expect(
      within(screen.getByRole("complementary", { name: "Comments" })).getByText(
        "Deleted text review",
      ),
    ).not.toBeNull();
    expect(screen.queryByText("Resolved review")).toBeNull();
  });

  it("toggles the rendered diff and line counts from the action bar", () => {
    render(page("Old text"));
    const actionBar = screen.getByRole("dialog", { name: "Document actions" });
    const toggle = within(actionBar).getByRole("button", {
      name: "Changes since previous snapshot",
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText("Old text")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("group", { name: "Removed content" }).textContent,
    ).toContain("Old text");
    expect(
      screen.getByRole("group", { name: "Added content" }).textContent,
    ).toContain("New text");
    expect(screen.queryByText("− Removed")).toBeNull();
    expect(screen.queryByText("+ Added")).toBeNull();
    expect(
      screen.getByRole("status", {
        name: "Changes since previous snapshot: 1 added lines, 1 removed lines",
      }),
    ).not.toBeNull();
    fireEvent.click(toggle);
    expect(screen.queryByText("Old text")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("New text")).not.toBeNull();
  });

  it("disables comparison without a baseline but accepts an empty snapshot", () => {
    const { rerender } = render(page());
    expect(
      screen
        .getByRole("button", { name: "Changes since previous snapshot" })
        .hasAttribute("disabled"),
    ).toBe(true);
    rerender(page(""));
    const toggle = screen.getByRole("button", {
      name: "Changes since previous snapshot",
    });
    expect(toggle.hasAttribute("disabled")).toBe(false);
    fireEvent.click(toggle);
    expect(
      screen.getByRole("group", { name: "Added content" }).textContent,
    ).toContain("New text");
  });
});
