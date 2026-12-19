import { renderWithRouter as render } from "./routerTestUtils";
import { create, toJson } from "@bufbuild/protobuf";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "./testUtils";
import { App } from "../App";
import { clearScrollPositions } from "../hooks/useScrollPosition";
import {
  CommentProgressSchema,
  CommentSchema,
  GetDocumentResponseSchema,
} from "../gen/sadoku/preview/v1/preview_pb";

class DirectoryEventSource extends EventTarget {
  static instances: DirectoryEventSource[] = [];
  closed = false;
  constructor(readonly url: string) {
    super();
    DirectoryEventSource.instances.push(this);
  }
  close() {
    this.closed = true;
  }
}

const documents = [
  { deleted: false, id: 1, relativePath: "guides/alpha.md", title: "Alpha" },
  { deleted: true, id: 2, relativePath: "beta.md", title: "Beta" },
  {
    deleted: false,
    id: 3,
    relativePath: "guides/nested/gamma.md",
    title: "Gamma",
  },
];

const installFetch = (
  failDocumentId?: number,
  pendingDocument?: Promise<Response>,
  directoryStatuses?: Array<Record<string, unknown>>,
  documentComments: ReturnType<typeof toJson>[] = [],
) =>
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        input instanceof Request
          ? new URL(input.url).pathname
          : new URL(String(input), globalThis.location.origin).pathname;
      if (url === "/__sadoku/directory-status") {
        if (!directoryStatuses) {
          return Promise.resolve(new Response("Not found", { status: 404 }));
        }
        const status =
          directoryStatuses.length > 1
            ? directoryStatuses.shift()
            : directoryStatuses[0];
        return Promise.resolve(Response.json(status));
      }
      if (url === "/__sadoku/documents") {
        return Promise.resolve(Response.json(documents));
      }
      if (url === "/sadoku.preview.v1.PreviewService/GetSession") {
        return Promise.resolve(
          Response.json({
            pullRequest: {
              description:
                "First paragraph\n\n**Important** details with [a link](https://example.com).",
              number: 23,
              title: "Improve documentation",
              url: "https://github.com/octo/repo/pull/23",
            },
          }),
        );
      }
      if (url === "/sadoku.preview.v1.PreviewService/ListDocumentRevisions") {
        return Promise.resolve(
          Response.json({
            revisions: [
              { id: "2", recordedAt: "2026-10-22T01:00:00.000Z" },
              { id: "1", recordedAt: "2026-10-22T00:00:00.000Z" },
            ],
          }),
        );
      }
      if (url === "/sadoku.preview.v1.PreviewService/GetDocumentRevision") {
        return new Request(input, init).json().then(({ revisionId }) =>
          Response.json({
            id: revisionId,
            recordedAt: "2026-10-22T00:00:00.000Z",
            markdown: "# Earlier document\n\n**Old content**",
          }),
        );
      }
      const documentMatch = url.match(/^\/__sadoku\/documents\/(\d+)$/);
      if (documentMatch) {
        const id = Number(documentMatch[1]);
        if (pendingDocument) {
          return pendingDocument;
        }
        if (id === failDocumentId) {
          return Promise.resolve(new Response("Failed", { status: 500 }));
        }
        return Promise.resolve(
          Response.json({
            deleted: id === 2,
            fileUrl: `file:///tmp/${id}.md`,
            markdown: `# Document ${id}\n`,
            previousMarkdown:
              id === 1 ? "# Earlier document\n\n**Old content**" : undefined,
            title: `Document ${id}`,
          }),
        );
      }
      const commentsMatch = url.match(
        /^\/__sadoku\/documents\/(\d+)\/comments$/,
      );
      if (commentsMatch) {
        return Promise.resolve(
          Response.json({
            comments: documentComments,
            filePath: `/tmp/${commentsMatch[1]}.md`,
          }),
        );
      }
      if (url === "/__sadoku/settings") {
        return Promise.resolve(Response.json({}));
      }
      return Promise.resolve(new Response("Not found", { status: 404 }));
    }),
  );

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});

afterEach(() => {
  cleanup();
  document.getElementById("sadoku-client-root")?.remove();
  clearScrollPositions();
  DirectoryEventSource.instances = [];
  vi.unstubAllGlobals();
});

describe("directory preview", () => {
  it("shows per-document progress and updates it after a comment notification", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    const fetchMock = vi.mocked(fetch);
    const fallback = fetchMock.getMockImplementation();
    if (!fallback) throw new Error("Missing preview fetch fixture.");
    let resolved = 1n;
    fetchMock.mockImplementation((input, init) => {
      if (String(input) === "/__sadoku/documents") {
        return Promise.resolve(
          Response.json(
            documents.map((doc) => ({
              ...doc,
              commentProgress: toJson(
                CommentProgressSchema,
                create(CommentProgressSchema, {
                  total: doc.id === 1 ? 2n : 0n,
                  resolved: doc.id === 1 ? resolved : 0n,
                }),
              ),
            })),
          ),
        );
      }
      return fallback(input, init);
    });
    history.replaceState(null, "", "/");
    render(<App />);

    const row = await screen.findByRole("treeitem", { name: /^alpha\.md/ });
    const progress = within(row).getByRole("progressbar", {
      name: "Comment resolution",
    });
    expect(progress.getAttribute("aria-valuetext")).toBe(
      "1 of 2 threads resolved",
    );
    const emptyRow = screen.getByRole("treeitem", { name: /^beta\.md/ });
    expect(within(emptyRow).getByText("No comments")).toBeTruthy();
    expect(within(emptyRow).queryByRole("progressbar")).toBeNull();

    resolved = 2n;
    DirectoryEventSource.instances
      .find((source) => source.url === "/__sadoku/events")
      ?.dispatchEvent(
        new MessageEvent("invalidate", { data: '{"resources":["documents"]}' }),
      );
    expect(await within(row).findByText("All resolved")).toBeTruthy();
    expect(progress.getAttribute("aria-valuetext")).toBe(
      "2 of 2 threads resolved",
    );
  });

  it.each([true, false])(
    "reloads files from the open folder and can retry a failed scan (sync=%s)",
    async (syncEnabled) => {
      const root = document.createElement("div");
      root.id = "sadoku-client-root";
      root.dataset.syncEnabled = String(syncEnabled);
      document.body.append(root);
      vi.stubGlobal("EventSource", DirectoryEventSource);
      const original = {
        id: 1,
        relativePath: "original.md",
        title: "original.md",
        deleted: false,
      };
      let files = [original];
      const reload = vi.fn(async () => {
        files = [
          {
            id: 2,
            relativePath: "added.md",
            title: "added.md",
            deleted: false,
          },
          { ...original, deleted: true },
        ];
        return Response.json({});
      });
      reload.mockResolvedValueOnce(
        Response.json(
          { code: "internal", message: "Folder unavailable" },
          { status: 500 },
        ),
      );
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const path = new URL(String(input), location.origin).pathname;
          if (path.endsWith("/ReloadDocuments")) return reload();
          if (path === "/__sadoku/documents") return Response.json(files);
          if (path === "/__sadoku/directory-status")
            return Response.json({
              state: "ready",
              detected: 1,
              registered: 1,
            });
          return Response.json({});
        }),
      );
      render(<App />);

      await screen.findByRole("treeitem", { name: "original.md" });
      expect(reload).not.toHaveBeenCalled();
      const list = within(screen.getByRole("main"));
      const reloadButton = await list.findByRole("button", {
        name: "Reload document list",
      });
      expect(
        screen.queryByRole("button", { name: "Reload preview" }),
      ).toBeNull();
      await waitFor(() =>
        expect(reloadButton).toHaveProperty("disabled", false),
      );
      fireEvent.click(reloadButton);
      await screen.findByText("Folder unavailable");
      expect(
        screen.getByRole("treeitem", { name: "original.md" }),
      ).not.toBeNull();
      fireEvent.click(
        await list.findByRole("button", { name: "Reload document list" }),
      );
      expect(
        await screen.findByRole("treeitem", { name: "added.md" }),
      ).not.toBeNull();
      expect(
        screen.getByRole("treeitem", { name: "original.md Deleted" }),
      ).not.toBeNull();
      expect(reload).toHaveBeenCalledTimes(2);
      expect(location.pathname).toBe("/");
    },
  );

  it("opens a comment location in the document and returns to comments", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    installFetch(undefined, undefined, undefined, [
      toJson(
        CommentSchema,
        create(CommentSchema, {
          id: 1n,
          author: { type: "human" },
          body: "Clarify this.",
          startLine: 1,
          endLine: 1,
          originalStartLine: 3,
          originalEndLine: 3,
          currentSourceText: "# Document 1",
          sourceText: "# Document 1",
        }),
      ),
    ]);
    history.replaceState(null, "", "/documents/1/comments");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Open comment 1 in document: Line 1 (originally line 3)",
      }),
    );
    await waitFor(() => expect(location.pathname).toBe("/documents/1"));
    expect(location.hash).toBe("#comment-1");
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    const block = scrollIntoView.mock.contexts.at(-1);
    if (!(block instanceof HTMLElement))
      throw new Error("Expected a document block");
    expect(block.getAttribute("data-source-line")).toBe("1");
    expect(
      screen.getByText("Clarify this.").closest("[data-selected]"),
    ).not.toBeNull();
    history.back();
    await screen.findByRole("button", {
      name: "Open comment 1 in document: Line 1 (originally line 3)",
    });
    expect(location.pathname).toBe("/documents/1/comments");
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("opens revisions from the document view and switches the rendered content", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "alpha.md" }));
    await screen.findByRole("heading", { name: "Document 1" });
    fireEvent.click(await screen.findByRole("button", { name: "Revisions" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Document revisions" }),
    );
    expect(dialog.getByRole("heading", { name: "Document 1" })).not.toBeNull();
    fireEvent.click(dialog.getByRole("combobox", { name: "Revision" }));
    fireEvent.click(await dialog.findByRole("option", { name: /1 earlier/ }));
    expect(
      await dialog.findByRole("heading", { name: "Earlier document" }),
    ).not.toBeNull();
    expect(dialog.getByText("Old content").tagName).toBe("STRONG");
    fireEvent.click(
      dialog.getByRole("button", { name: "Close document revisions" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Document revisions" }),
      ).toBeNull(),
    );
    expect(
      screen
        .getByRole("tab", { name: "Preview" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(location.pathname).toBe("/documents/1");
  });
  it("shows pull request metadata above the document tree", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Improve documentation #23",
      }),
    ).not.toBeNull();
    const pullRequestLink = screen.getByRole("link", { name: "#23" });
    expect(pullRequestLink.getAttribute("href")).toBe(
      "https://github.com/octo/repo/pull/23",
    );
    expect(screen.getByText("First paragraph").tagName).toBe("P");
    expect(screen.getByText("Important").tagName).toBe("STRONG");
    expect(
      screen.getByRole("link", { name: "a link" }).getAttribute("href"),
    ).toBe("https://example.com");
    expect(screen.getByRole("treeitem", { name: "alpha.md" })).not.toBeNull();
  });
  it("renders pull request images using the displayed document revision", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    const githubHeadSha = "a".repeat(40);
    const markdown = [
      "![Flow][diagram]",
      "![External](https://example.com/image.png)",
      "[Relative link](../guide.md)",
      "",
      "[diagram]: ../images/flow%20chart.svg#step",
    ].join("\n");
    const document = create(GetDocumentResponseSchema, {
      githubHeadSha,
      title: "Pull request Markdown",
      markdown,
    });
    installFetch(
      undefined,
      Promise.resolve(
        Response.json(toJson(GetDocumentResponseSchema, document)),
      ),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "alpha.md" }));

    const flow = await screen.findByRole("img", { name: "Flow" });
    const source = new URL(flow.getAttribute("src") ?? "", location.origin);
    expect(source.pathname).toBe("/__sadoku/documents/1/github-image");
    expect(source.searchParams.get("src")).toBe("../images/flow%20chart.svg");
    expect(source.searchParams.get("ref")).toBe(githubHeadSha);
    expect(source.hash).toBe("#step");
    expect(
      screen.getByRole("img", { name: "External" }).getAttribute("src"),
    ).toBe("https://example.com/image.png");
    expect(
      screen.getByRole("link", { name: "Relative link" }).getAttribute("href"),
    ).toBe("../guide.md");

    fireEvent.click(await screen.findByRole("button", { name: "Revisions" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Document revisions" }),
    );
    expect(
      (await dialog.findByRole("img", { name: "Flow" })).getAttribute("src"),
    ).toBe(flow.getAttribute("src"));
  });
  it("shows preparation progress and switches to the list when ready", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch(undefined, undefined, [
      { state: "loading", detected: 3, registered: 1 },
      { state: "ready", detected: 3, registered: 3 },
    ]);
    render(<App />);

    expect(await screen.findByText("Detecting documents")).not.toBeNull();
    expect(screen.getByText("Detected 3 · Registered 1")).not.toBeNull();
    expect(
      await screen.findByRole(
        "treeitem",
        { name: "alpha.md" },
        {
          timeout: 1500,
        },
      ),
    ).not.toBeNull();
  });

  it("shows directory preparation failures", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch(undefined, undefined, [
      {
        state: "error",
        detected: 2,
        registered: 0,
        error: { name: "Error", message: "scan failed" },
      },
    ]);
    render(<App />);

    expect(await screen.findByText("Could not load documents")).not.toBeNull();
    expect(screen.getByText("scan failed")).not.toBeNull();
  });
  it("lists documents, routes to one, and returns through breadcrumbs", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);

    expect(
      await screen.findByRole("treeitem", { name: "alpha.md" }),
    ).not.toBeNull();
    expect(
      screen.getByRole("treeitem", { name: "beta.md Deleted" }),
    ).not.toBeNull();
    expect(screen.getByRole("treeitem", { name: /guides/ })).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "guides folder" }),
    ).not.toBeNull();
    expect(screen.getByRole("img", { name: "Sadoku" })).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Open settings" }),
    ).not.toBeNull();
    expect(screen.queryByRole("tab", { name: "Preview" })).toBeNull();
    expect(
      screen.queryByRole("tab", { name: "Comments, 0 unresolved" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("treeitem", { name: "alpha.md" }));
    expect(
      await screen.findByRole("heading", { name: "Document 1" }),
    ).not.toBeNull();
    expect(location.pathname).toBe("/documents/1");
    const breadcrumbs = screen.getByRole("navigation", {
      name: "Document path",
    });
    expect(breadcrumbs.textContent).toContain("guides");
    expect(breadcrumbs.textContent).toContain("alpha.md");
    fireEvent.click(screen.getByRole("button", { name: "guides" }));
    const directoryDialog = await screen.findByRole("dialog", {
      name: "guides",
    });
    expect(directoryDialog.textContent).toContain("alpha.md");
    expect(directoryDialog.textContent).not.toContain("gamma.md");
    const currentDocument = screen.getByRole("button", {
      name: "alpha.md Current",
    });
    expect(currentDocument.getAttribute("aria-current")).toBe("page");
    fireEvent.click(currentDocument);
    await waitFor(() => expect(location.pathname).toBe("/documents/1"));
    expect(screen.queryByRole("button", { name: "← Documents" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Documents" }));
    expect(
      await screen.findByRole("treeitem", { name: "beta.md Deleted" }),
    ).not.toBeNull();
    expect(location.pathname).toBe("/");
  });

  it("expands directories only from their explicit expand control", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);

    await screen.findByRole("treeitem", { name: "alpha.md" });
    const guides = screen.getByRole("treeitem", { name: /guides/ });
    const expandGuides = screen.getByRole("button", { name: "guides folder" });

    fireEvent.click(guides);
    expect(screen.getByRole("treeitem", { name: "alpha.md" })).not.toBeNull();

    fireEvent.click(expandGuides);
    await waitFor(() =>
      expect(screen.queryByRole("treeitem", { name: "alpha.md" })).toBeNull(),
    );

    fireEvent.click(screen.getByRole("button", { name: "guides folder" }));
    expect(
      await screen.findByRole("treeitem", { name: "alpha.md" }),
    ).not.toBeNull();
  });

  it("marks deleted documents and explains that their snapshot is shown", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);

    fireEvent.click(
      await screen.findByRole("treeitem", { name: "beta.md Deleted" }),
    );
    expect(await screen.findByText("Deleted document")).not.toBeNull();
    expect(screen.getByText(/saved snapshot is being shown/)).not.toBeNull();
  });

  it("routes between preview and comments and restores the view from history", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);

    fireEvent.click(await screen.findByRole("treeitem", { name: "alpha.md" }));
    await screen.findByRole("heading", { name: "Document 1" });
    fireEvent.click(
      screen.getByRole("tab", { name: "Comments, 0 unresolved" }),
    );
    await waitFor(() =>
      expect(location.pathname).toBe("/documents/1/comments"),
    );
    expect(
      await screen.findByRole("group", { name: "Comment filters" }),
    ).not.toBeNull();

    history.replaceState(null, "", "/documents/1");
    dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => expect(location.pathname).toBe("/documents/1"));
    expect(
      screen
        .getByRole("tab", { name: "Preview" })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("restores independent view and document scroll positions", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    let scrollY = 0;
    vi.stubGlobal("scrollY", 0);
    Object.defineProperty(globalThis, "scrollY", {
      configurable: true,
      get: () => scrollY,
    });
    const scrollTo = vi.fn(
      (optionsOrX: ScrollToOptions | number, y?: number) => {
        scrollY =
          typeof optionsOrX === "number" ? (y ?? 0) : (optionsOrX.top ?? 0);
      },
    );
    vi.stubGlobal("scrollTo", scrollTo);
    const setScrollY = (value: number) => {
      scrollY = value;
      document.dispatchEvent(new Event("scroll"));
    };
    render(<App />);

    fireEvent.click(await screen.findByRole("treeitem", { name: "alpha.md" }));
    await screen.findByRole("heading", { name: "Document 1" });
    await waitFor(() => expect(scrollTo).toHaveBeenCalled());
    expect(scrollY).toBe(0);
    setScrollY(120);

    fireEvent.click(
      screen.getByRole("tab", { name: "Comments, 0 unresolved" }),
    );
    await screen.findByRole("group", { name: "Comment filters" });
    await waitFor(() => expect(scrollY).toBe(0));
    setScrollY(340);

    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
    await waitFor(() => expect(location.pathname).toBe("/documents/1"));
    await waitFor(() => expect(scrollY).toBe(120));
    setScrollY(240);

    history.back();
    await waitFor(() =>
      expect(location.pathname).toBe("/documents/1/comments"),
    );
    await waitFor(() => expect(scrollY).toBe(340));

    setScrollY(460);
    history.forward();
    await waitFor(() => expect(location.pathname).toBe("/documents/1"));
    await waitFor(() => expect(scrollY).toBe(240));
    history.back();
    await waitFor(() =>
      expect(location.pathname).toBe("/documents/1/comments"),
    );
    await waitFor(() => expect(scrollY).toBe(460));

    fireEvent.click(screen.getByRole("link", { name: "Documents" }));
    fireEvent.click(
      await screen.findByRole("treeitem", { name: "beta.md Deleted" }),
    );
    await screen.findByText("Deleted document");
    await waitFor(() => expect(scrollY).toBe(0));
  });

  it("opens a document comments deep link and shows invalid documents as not found", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    history.replaceState(null, "", "/documents/2/comments");
    const { unmount } = render(<App />);
    expect(
      await screen.findByRole("group", { name: "Comment filters" }),
    ).not.toBeNull();
    expect(location.pathname).toBe("/documents/2/comments");
    expect(
      screen.queryByRole("dialog", { name: "Document actions" }),
    ).toBeNull();
    expect(
      screen
        .getByRole("tab", {
          name: "Comments, 0 unresolved",
        })
        .getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
    expect(
      await screen.findByRole("heading", { name: "Document 2" }),
    ).not.toBeNull();
    expect(location.pathname).toBe("/documents/2");
    expect(
      screen.getByRole("dialog", { name: "Document actions" }),
    ).not.toBeNull();

    unmount();
    history.replaceState(null, "", "/documents/999");
    render(<App />);
    expect(await screen.findByText("Document not found.")).not.toBeNull();
    expect(document.title).toBe("Not Found — Sadoku");
  });

  it("renders the empty state", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(
          String(input) === "/__sadoku/documents"
            ? Response.json([])
            : Response.json({}),
        ),
      ),
    );
    render(<App />);
    expect(
      await screen.findByText("No Markdown documents found."),
    ).not.toBeNull();
  });

  it("keeps the shared header mounted while a document loads", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    let resolveDocument!: (response: Response) => void;
    const pendingDocument = new Promise<Response>((resolve) => {
      resolveDocument = resolve;
    });
    installFetch(undefined, pendingDocument);
    const { container } = render(<App />);

    const documentButton = await screen.findByRole("treeitem", {
      name: "alpha.md",
    });
    fireEvent.click(documentButton);
    expect(await screen.findByText("Loading preview...")).not.toBeNull();
    expect(container.querySelector("header")).not.toBeNull();
    expect(screen.queryByRole("tab", { name: "Preview" })).toBeNull();

    resolveDocument(
      Response.json({
        fileUrl: "file:///tmp/1.md",
        markdown: "# Document 1\n",
        title: "Document 1",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Document 1" }),
    ).not.toBeNull();
    expect(container.querySelector("header")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "Preview" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("keeps the preview alive while switching document EventSources", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch();
    render(<App />);
    const firstDocument = await screen.findByRole("treeitem", {
      name: "alpha.md",
    });
    const keepAliveEvents = DirectoryEventSource.instances.at(-1)!;
    expect(keepAliveEvents.url).toBe("/__sadoku/events");
    fireEvent.click(firstDocument);
    await screen.findByRole("heading", { name: "Document 1" });
    const documentOneEvents = DirectoryEventSource.instances.at(-1)!;
    fireEvent.click(screen.getByRole("link", { name: "Documents" }));
    await screen.findByRole("treeitem", { name: "beta.md Deleted" });
    expect(documentOneEvents.closed).toBe(true);
    expect(keepAliveEvents.closed).toBe(false);
    fireEvent.click(screen.getByRole("treeitem", { name: "beta.md Deleted" }));
    expect(screen.queryByRole("heading", { name: "Document 1" })).toBeNull();
    await screen.findByRole("heading", { name: "Document 2" });
    expect(DirectoryEventSource.instances.at(-1)?.url).toBe(
      "/__sadoku/documents/2/events",
    );
    expect(keepAliveEvents.closed).toBe(false);
  });

  it("can return to the list after a document error", async () => {
    vi.stubGlobal("EventSource", DirectoryEventSource);
    installFetch(1);
    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "alpha.md" }));
    expect(
      await screen.findByText("Failed to load Markdown: 500"),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Documents" }));
    await waitFor(() =>
      expect(
        screen.getByRole("treeitem", { name: "beta.md Deleted" }),
      ).not.toBeNull(),
    );
  });
});
