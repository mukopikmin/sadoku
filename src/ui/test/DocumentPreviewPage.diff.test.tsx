import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentPreviewPage } from "../pages/DocumentPreviewPage";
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

const patchDocumentId = 3;
const diff = "--- a/app.txt\n+++ b/app.txt\n@@ -1 +1 @@\n-old\n+new";
const patchMarkdown = `\`\`\`diff\n${diff}\n\`\`\`\n\n\`\`\`diff\n-before\n+after\n\`\`\``;

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));
vi.mock("../hooks/useComments", () => ({
  useCommentsQuery: (documentId?: number) => ({
    data: {
      comments:
        documentId === patchDocumentId
          ? [createComment({ body: patchMarkdown })]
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
) => (
  <DocumentPreviewPage
    document={{
      canRestore,
      deleted: false,
      fileUrl: "file:///doc.md",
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
    staleCommentCount={0}
    unresolvedCommentCount={0}
    view={view}
  />
);

describe("applying unified diffs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports a conflict and applies the original code block on retry", async () => {
    const requests: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        expect(new URL(request.url).pathname).toBe(
          "/sadoku.preview.v1.PreviewService/ApplyFileDiff",
        );
        requests.push(await request.json());
        if (requests.length === 1) {
          return Response.json(
            { code: "aborted", message: "The patch does not match the file." },
            { status: 409 },
          );
        }
        return Response.json({ relativePath: "app.txt" });
      },
    );

    render(page(undefined, "comments", "New text", true, patchDocumentId));
    fireEvent.click(screen.getByRole("button", { name: "Apply patch" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "The patch does not match the file.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Apply patch" }));
    expect(await screen.findByText("Applied to app.txt")).not.toBeNull();
    expect(requests).toEqual([
      { documentId: String(patchDocumentId), diff },
      { documentId: String(patchDocumentId), diff },
    ]);
  });

  it("keeps patches read-only in the document body and remote comments", () => {
    const { rerender } = render(
      page(undefined, "preview", patchMarkdown, true),
    );
    expect(screen.queryByRole("button", { name: "Apply patch" })).toBeNull();
    rerender(page(undefined, "comments", "New text", false, patchDocumentId));
    expect(screen.queryByRole("button", { name: "Apply patch" })).toBeNull();
  });
});

describe("document changes option", () => {
  it("navigates visible deleted comments and removes navigation in the comment view", async () => {
    const { container, rerender } = render(page("Old text"));
    expect(
      screen.queryByRole("group", { name: "Comment navigation" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Changes since previous snapshot" }),
    );
    const next = await screen.findByRole("button", {
      name: "Next comment location",
    });
    expect(next.hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("img", { name: "Comments" }).textContent).toBe("");
    expect(
      within(
        screen.getByRole("group", { name: "Comment navigation" }),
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

  it("toggles the rendered diff and line counts from the document action bar", () => {
    render(page("Old text"));
    const toggle = screen.getByRole("button", {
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
