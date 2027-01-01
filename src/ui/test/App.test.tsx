import { renderWithRouter as render } from "./routerTestUtils";
import { cleanup, fireEvent, screen, waitFor, within } from "./testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { create, toJson } from "@bufbuild/protobuf";
import { App } from "../App";
import {
  CommentReplySchema,
  CommentSchema,
} from "../gen/sadoku/preview/v1/preview_pb";
import { initializeMermaid } from "../markdown/mermaid";

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));

class TestEventSource extends EventTarget {
  static instances: TestEventSource[] = [];

  constructor() {
    super();
    TestEventSource.instances.push(this);
  }

  close() {}
}

afterEach(() => {
  cleanup();
  document.getElementById("sadoku-client-root")?.remove();
  vi.restoreAllMocks();
  if (originalScrollIntoView) {
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  } else {
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  }
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-code-wrap");
  document.documentElement.removeAttribute("data-show-highlight-boundaries");
  document.documentElement.removeAttribute("data-wide-layout");
  document.documentElement.removeAttribute("data-wide-tables");
  document.documentElement.removeAttribute("style");
  globalThis.localStorage?.clear?.();
  TestEventSource.instances = [];
  vi.mocked(initializeMermaid).mockClear();
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("opens statistics from settings and restores focus without closing settings", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    const statisticsRequests = vi.fn(() =>
      Response.json({
        commentCount: { bot: "4", human: "12" },
        databaseSize: "1536",
        documentCount: "3",
      }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(Response.json([]));
        }
        if (url === "/__sadoku/directory-status") {
          return Promise.resolve(Response.json({ state: "ready" }));
        }
        if (url === "/__sadoku/settings") {
          return Promise.resolve(Response.json({ theme: "light" }));
        }
        if (url === "/__sadoku/github-account") {
          return Promise.resolve(Response.json({ ok: false }));
        }
        if (url.endsWith("/GetStatistics")) {
          return Promise.resolve(statisticsRequests());
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    const settingsButton = await screen.findByRole("button", {
      name: "Open settings",
    });
    const navigation = screen.getByRole("navigation", {
      name: "Application actions",
    });
    expect(
      within(navigation).queryByRole("button", {
        name: /statistics/i,
      }),
    ).toBeNull();
    expect(statisticsRequests).not.toHaveBeenCalled();

    fireEvent.click(settingsButton);
    const settings = await screen.findByRole("dialog", { name: "Settings" });
    const statisticsButton = within(settings).getByRole("button", {
      name: "Database statistics",
    });
    await waitFor(() => expect(document.activeElement).toBe(settings));
    expect(statisticsRequests).not.toHaveBeenCalled();
    const directoryInput =
      await within(settings).findByPlaceholderText("Add a directory");
    fireEvent.change(directoryInput, { target: { value: "draft" } });

    for (const closeWithEscape of [false, true]) {
      fireEvent.click(statisticsButton);
      const statistics = await screen.findByRole("dialog", {
        name: "Database statistics",
      });
      expect(await within(statistics).findByText("1.5 KB")).not.toBeNull();
      await waitFor(() =>
        expect(statistics.contains(document.activeElement)).toBe(true),
      );
      if (closeWithEscape) {
        fireEvent.keyDown(statistics, { key: "Escape" });
      } else {
        fireEvent.click(
          within(statistics).getByRole("button", {
            name: "Close database statistics",
          }),
        );
      }
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", {
            name: "Database statistics",
          }),
        ).toBeNull(),
      );
      expect(screen.getByRole("dialog", { name: "Settings" })).toBe(settings);
      expect((directoryInput as HTMLInputElement).value).toBe("draft");
      await waitFor(() =>
        expect(document.activeElement).toBe(statisticsButton),
      );
    }
    expect(statisticsRequests).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(settings, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Settings",
        }),
      ).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(settingsButton));
    fireEvent.click(settingsButton);
    await screen.findByRole("dialog", { name: "Settings" });
    expect(
      screen.queryByRole("dialog", { name: "Database statistics" }),
    ).toBeNull();
    expect(statisticsRequests).toHaveBeenCalledTimes(2);
  });

  it("manages global instructions from the header without a selected document", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/__sadoku/documents") return Response.json([]);
      if (url === "/__sadoku/directory-status") {
        return Response.json({ state: "ready" });
      }
      if (url === "/__sadoku/global-instructions") {
        return Response.json({
          instructions: [
            {
              id: 1,
              content: "Shared review guidance\n\nAnother shared instruction",
              createdAt: "created",
              updatedAt: "updated",
            },
          ],
        });
      }
      return new Response("Not found.", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    const trigger = await screen.findByRole("button", {
      name: "Open global instructions",
    });
    expect(
      fetchMock.mock.calls.some(
        ([url]) => String(url) === "/__sadoku/global-instructions",
      ),
    ).toBe(false);
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", {
      name: "Global instructions",
    });
    expect(
      await within(dialog).findByText(/Shared review guidance/),
    ).not.toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Global instructions" }),
      ).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    const settings = await screen.findByRole("dialog", { name: "Settings" });
    expect(within(settings).queryByText("Global instructions")).toBeNull();
    expect(
      within(settings).queryByRole("button", { name: "Add Instruction" }),
    ).toBeNull();
  });

  it("opens the same global manager from document instructions and returns focus to the header", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Response.json([
            {
              id: 1,
              relativePath: "test.md",
              title: "test.md",
            },
          ]);
        }
        if (url === "/__sadoku/directory-status") {
          return Response.json({ state: "ready" });
        }
        if (url === "/__sadoku/documents/1") {
          return Response.json({
            fileUrl: "file:///tmp/test.md",
            markdown: "# Test",
            title: "test.md",
          });
        }
        if (url === "/__sadoku/documents/1/comments") {
          return Response.json({ comments: [], filePath: "/tmp/test.md" });
        }
        if (url === "/__sadoku/documents/1/instructions") {
          return Response.json({ instructions: [] });
        }
        if (url === "/__sadoku/documents/1/memories") {
          return Response.json({ memories: [] });
        }
        if (url === "/__sadoku/global-instructions") {
          return Response.json({
            instructions: [
              {
                id: 1,
                content: "Shared review guidance",
                createdAt: "created",
                updatedAt: "updated",
              },
            ],
          });
        }
        return new Response("Not found.", { status: 404 });
      }),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Instructions" }),
    );
    const documentDialog = await screen.findByRole("dialog", {
      name: "Document instructions",
    });
    expect(
      within(documentDialog).queryByText("Shared review guidance"),
    ).toBeNull();
    fireEvent.click(
      within(documentDialog).getByRole("button", {
        name: "Manage global instructions",
      }),
    );
    const manager = await screen.findByRole("dialog", {
      name: "Global instructions",
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Document instructions" }),
      ).toBeNull(),
    );
    expect(
      await within(manager).findByText("Shared review guidance"),
    ).not.toBeNull();
    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    fireEvent.click(
      within(manager).getByRole("button", {
        name: "Close global instructions",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Global instructions" }),
      ).toBeNull(),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Open global instructions" }),
      ),
    );
  });

  it.each(["Reading guide", undefined])(
    "keeps the action bar table of contents stable with optional title %s while document navigation moves on scroll",
    async (displayTitle) => {
      vi.stubGlobal("EventSource", TestEventSource);
      const scrollIntoView = vi.fn();
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL) => {
          const url = String(input);
          if (url === "/__sadoku/documents") {
            return Promise.resolve(
              Response.json([
                { id: 1, relativePath: "guide.md", title: "guide.md" },
              ]),
            );
          }
          if (url === "/__sadoku/documents/1") {
            return Promise.resolve(
              Response.json({
                fileUrl: "file:///tmp/guide.md",
                title: "guide.md",
                displayTitle,
                markdown: "# Introduction\n\nBody\n\n## Details\n\nMore text",
              }),
            );
          }
          if (url === "/__sadoku/documents/1/comments") {
            return Promise.resolve(Response.json({ comments: [] }));
          }
          return Promise.resolve(new Response("Not found.", { status: 404 }));
        }),
      );
      let documentBottom = 180;
      const originalRect = HTMLElement.prototype.getBoundingClientRect;
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect",
      ).mockImplementation(function (this: HTMLElement) {
        const original = originalRect.call(this);
        if (this.tagName === "HEADER") {
          return { ...original, top: 0, bottom: 64, height: 64 };
        }
        if (this.getAttribute("aria-label") === "Document header") {
          return {
            ...original,
            top: documentBottom - 100,
            bottom: documentBottom,
            height: 100,
          };
        }
        return original;
      });

      render(<App />);
      fireEvent.click(
        await screen.findByRole("treeitem", { name: "guide.md" }),
      );
      await screen.findByRole("button", {
        name: displayTitle ? "Edit title" : "Set title",
      });
      const titleActions = within(
        screen.getByRole("region", { name: "Document header" }),
      ).getByRole("group", { name: "Document title actions" });
      const documentTools = within(titleActions).getByRole("group", {
        name: "Document tools",
      });
      expect(
        within(titleActions).getByRole("button", {
          name: displayTitle ? "Edit title" : "Set title",
        }),
      ).not.toBeNull();
      expect(
        within(
          screen.getByRole("dialog", { name: "Document actions" }),
        ).getByRole("button", { name: "Table of contents" }),
      ).not.toBeNull();
      const header = within(screen.getByRole("banner"));
      expect(
        header.queryByRole("button", { name: "Table of contents" }),
      ).toBeNull();
      expect(
        within(titleActions).getByRole("tablist", { name: "Preview views" }),
      ).not.toBeNull();
      expect(
        within(titleActions).getByRole("tab", { name: "Preview" }).textContent,
      ).toBe("Preview");
      expect(
        within(titleActions).getByRole("tab", {
          name: "Comments, 0 unresolved",
        }).textContent,
      ).toBe("Comments");
      expect(
        screen.getAllByRole("tablist", { name: "Preview views" }),
      ).toHaveLength(1);
      expect(header.queryByRole("separator")).toBeNull();
      expect(header.getByRole("link", { name: "guide.md" })).not.toBeNull();

      const tocButton = screen.getByRole("button", {
        name: "Table of contents",
      });
      documentBottom = 64;
      fireEvent.scroll(window);
      await header.findByRole("tab", { name: "Preview" });
      expect(
        within(titleActions).getByRole("group", { name: "Document tools" }),
      ).toBe(documentTools);
      expect(
        header.queryByRole("group", { name: "Document tools" }),
      ).toBeNull();
      fireEvent.click(tocButton);
      expect(
        header.getByRole("link", { name: "guide.md" }).getAttribute("href"),
      ).toBe("file:///tmp/guide.md");
      if (displayTitle) expect(header.getByText(displayTitle)).not.toBeNull();
      expect(header.getAllByText("guide.md")).toHaveLength(1);
      const applicationActions = header.getByRole("navigation", {
        name: "Application actions",
      });
      expect(
        within(applicationActions).getByRole("tab", { name: "Preview" })
          .textContent,
      ).toBe("");
      expect(
        within(applicationActions).getByRole("tab", {
          name: "Comments, 0 unresolved",
        }).textContent,
      ).toBe("");
      expect(
        within(applicationActions).queryByRole("button", {
          name: "Table of contents",
        }),
      ).toBeNull();
      expect(
        within(applicationActions)
          .getByRole("separator")
          .getAttribute("aria-orientation"),
      ).toBe("vertical");
      expect(
        within(applicationActions).getByRole("tablist", {
          name: "Preview views",
        }),
      ).not.toBeNull();
      expect(
        screen.getAllByRole("tablist", { name: "Preview views" }),
      ).toHaveLength(1);
      const toc = await screen.findByRole("navigation", {
        name: "Table of contents",
      });
      const details = within(toc).getByRole("treeitem", { name: "Details" });
      fireEvent.click(details);
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
      expect(scrollIntoView.mock.instances.at(-1)).toBe(
        screen.getByRole("heading", { name: "Details" }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole("navigation", { name: "Table of contents" }),
        ).toBeNull(),
      );

      documentBottom = 180;
      fireEvent.scroll(window);
      await waitFor(() => expect(header.queryByRole("tablist")).toBeNull());
      expect(header.getByRole("link", { name: "guide.md" })).not.toBeNull();
      expect(header.queryByText("Reading guide")).toBeNull();
      expect(header.queryByRole("separator")).toBeNull();
      expect(
        within(titleActions).getByRole("tab", { name: "Preview" }).textContent,
      ).toBe("Preview");
      expect(
        within(titleActions).getByRole("tablist", { name: "Preview views" }),
      ).not.toBeNull();
      expect(
        screen.getAllByRole("tablist", { name: "Preview views" }),
      ).toHaveLength(1);

      documentBottom = 20;
      fireEvent.scroll(window);
      await header.findByRole("tab", { name: "Preview" });
      fireEvent.click(
        screen.getByRole("tab", { name: "Comments, 0 unresolved" }),
      );
      await waitFor(() =>
        expect(
          header
            .getByRole("tab", { name: "Comments, 0 unresolved" })
            .getAttribute("aria-selected"),
        ).toBe("true"),
      );
      if (displayTitle)
        expect(
          screen.getByRole("heading", { name: displayTitle }),
        ).not.toBeNull();
      expect(
        header
          .getByRole("tab", { name: "Comments, 0 unresolved" })
          .getAttribute("aria-selected"),
      ).toBe("true");

      expect(
        screen.queryByRole("button", { name: "Table of contents" }),
      ).toBeNull();
      documentBottom = 180;
      fireEvent.scroll(window);
      await waitFor(() => expect(header.queryByRole("tablist")).toBeNull());
      const commentsTitleActions = within(
        screen.getByRole("region", { name: "Document header" }),
      );
      expect(
        commentsTitleActions.getByRole("button", {
          name: displayTitle ? "Edit title" : "Set title",
        }),
      ).not.toBeNull();
      expect(
        commentsTitleActions.getByRole("tab", { name: "Preview" }).textContent,
      ).toBe("Preview");
      expect(
        commentsTitleActions.getByRole("tab", {
          name: "Comments, 0 unresolved",
        }).textContent,
      ).toBe("Comments");
      expect(
        screen.getAllByRole("tablist", { name: "Preview views" }),
      ).toHaveLength(1);

      documentBottom = 20;
      fireEvent.scroll(window);
      const commentsPreview = await header.findByRole("tab", {
        name: "Preview",
      });
      expect(commentsPreview.textContent).toBe("");
      if (displayTitle) expect(header.getByText(displayTitle)).not.toBeNull();
      expect(header.getAllByText("guide.md")).toHaveLength(1);
      fireEvent.click(commentsPreview);
      await waitFor(() =>
        expect(
          header
            .getByRole("tab", { name: "Preview" })
            .getAttribute("aria-selected"),
        ).toBe("true"),
      );
      fireEvent.click(screen.getByRole("link", { name: "Documents" }));
      await screen.findByRole("treeitem", { name: "guide.md" });
      expect(
        screen.queryByRole("button", { name: "Table of contents" }),
      ).toBeNull();
    },
  );

  it("opens the tags dialog and restores focus to the header button", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(Response.json([]));
        }
        if (url === "/__sadoku/directory-status") {
          return Promise.resolve(Response.json({ state: "ready" }));
        }
        if (url === "/__sadoku/tags") return Promise.resolve(Response.json([]));
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    const tagsButton = await screen.findByRole("button", { name: "Open tags" });
    fireEvent.click(tagsButton);

    const dialog = await screen.findByRole("dialog", { name: "Tags" });
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    );
    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Tags" })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(tagsButton));
  });

  it("reruns mermaid rendering when returning to the preview view", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents/1") {
          return Promise.resolve(
            Response.json({
              fileUrl: "file:///tmp/example.md",
              markdown: "```mermaid\ngraph TD\n  A --> B\n```\n",
              title: "example.md",
            }),
          );
        }
        if (url === "/__sadoku/documents/1/comments") {
          return Promise.resolve(
            Response.json({
              comments: [],
              filePath: "/tmp/example.md",
            }),
          );
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));

    await waitFor(() => expect(initializeMermaid).toHaveBeenCalledTimes(1));

    fireEvent.click(
      screen.getByRole("tab", { name: "Comments, 0 unresolved" }),
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole("tab", { name: "Comments, 0 unresolved" })
          .getAttribute("aria-selected"),
      ).toBe("true"),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));

    await waitFor(() => expect(initializeMermaid).toHaveBeenCalledTimes(2));

    TestEventSource.instances[0]?.dispatchEvent(new Event("error"));
    const connectionStatus = await screen.findByRole("status");
    expect(connectionStatus.textContent).toContain("Connection lost");
    expect(
      connectionStatus.querySelector('svg[aria-hidden="true"]'),
    ).not.toBeNull();
    fireEvent.pointerEnter(connectionStatus);
    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "Connection lost",
    );
    fireEvent.pointerLeave(connectionStatus);

    TestEventSource.instances[0]?.dispatchEvent(new Event("open"));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it.each([true, false])(
    "reloads the Markdown and comments without changing views (sync=%s)",
    async (syncEnabled) => {
      const root = document.createElement("div");
      root.id = "sadoku-client-root";
      root.dataset.syncEnabled = String(syncEnabled);
      document.body.append(root);
      let documentRequests = 0;
      let commentRequests = 0;
      vi.stubGlobal("EventSource", TestEventSource);
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL) => {
          const url = String(input);
          if (url === "/__sadoku/documents") {
            return Promise.resolve(
              Response.json([
                {
                  id: 1,
                  relativePath: "test.md",
                  title: "test.md",
                },
              ]),
            );
          }
          if (url === "/__sadoku/documents") {
            return Promise.resolve(
              Response.json([
                {
                  id: 1,
                  relativePath: "test.md",
                  title: "test.md",
                },
              ]),
            );
          }
          if (url === "/__sadoku/documents/1") {
            documentRequests += 1;
            return Promise.resolve(
              Response.json({
                fileUrl: "file:///tmp/example.md",
                markdown:
                  documentRequests === 1
                    ? "# Original title\n\n```mermaid\ngraph TD\n  A --> B\n```\n"
                    : "# Updated title\n\n```mermaid\ngraph LR\n  C --> D\n```\n",
                title: "example.md",
              }),
            );
          }
          if (url === "/__sadoku/documents/1/comments") {
            commentRequests += 1;
            return Promise.resolve(
              Response.json({
                comments: [],
                filePath: "/tmp/example.md",
              }),
            );
          }
          return Promise.resolve(new Response("Not found.", { status: 404 }));
        }),
      );

      render(<App />);
      fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));

      await screen.findByRole("heading", { name: "Original title" });
      await waitFor(() => expect(initializeMermaid).toHaveBeenCalledTimes(1));

      fireEvent.click(
        screen.getByRole("tab", { name: "Comments, 0 unresolved" }),
      );
      await waitFor(() =>
        expect(
          screen
            .getByRole("tab", { name: "Comments, 0 unresolved" })
            .getAttribute("aria-selected"),
        ).toBe("true"),
      );

      if (syncEnabled) {
        expect(
          screen.queryByRole("button", { name: "Reload preview" }),
        ).toBeNull();
        TestEventSource.instances.at(-1)?.dispatchEvent(
          new MessageEvent("invalidate", {
            data: JSON.stringify({ resources: ["document", "comments"] }),
          }),
        );
      } else {
        expect(TestEventSource.instances).toHaveLength(0);
      }

      const reloadButton = await screen.findByRole("button", {
        name: "Reload preview",
      });
      const previewNavigation = screen.getByRole("navigation", {
        name: "Application actions",
      });
      expect(
        within(previewNavigation).getByRole("button", {
          name: "Reload preview",
        }),
      ).toBe(reloadButton);

      fireEvent.click(reloadButton);

      await waitFor(() => {
        expect(documentRequests).toBe(2);
        expect(commentRequests).toBe(2);
      });
      expect(documentRequests).toBe(2);
      expect(commentRequests).toBe(2);
      expect(
        screen
          .getByRole("tab", { name: "Comments, 0 unresolved" })
          .getAttribute("aria-selected"),
      ).toBe("true");
      vi.mocked(initializeMermaid).mockClear();
      fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
      await screen.findByRole("heading", { name: "Updated title" });
      await waitFor(() => expect(initializeMermaid).toHaveBeenCalledTimes(1));
      expect(document.querySelector(".mermaid")?.textContent).toBe(
        "graph LR\n  C --> D",
      );
      expect(initializeMermaid).toHaveBeenLastCalledWith({ theme: "default" });
    },
  );

  it("keeps the reload action available when reloading Markdown fails", async () => {
    let documentRequests = 0;
    vi.stubGlobal("EventSource", TestEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents/1") {
          documentRequests += 1;
          return documentRequests === 1
            ? Promise.resolve(
                Response.json({
                  fileUrl: "file:///tmp/example.md",
                  markdown: "# Original title\n",
                  title: "example.md",
                }),
              )
            : Promise.resolve(new Response("Failed.", { status: 500 }));
        }
        if (url === "/__sadoku/documents/1/comments") {
          return Promise.resolve(
            Response.json({
              comments: [],
              filePath: "/tmp/example.md",
            }),
          );
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));
    await screen.findByRole("heading", { name: "Original title" });
    TestEventSource.instances.at(-1)?.dispatchEvent(
      new MessageEvent("invalidate", {
        data: JSON.stringify({ resources: ["document", "comments"] }),
      }),
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Reload preview",
      }),
    );

    await waitFor(() => expect(documentRequests).toBe(2));
    expect(
      screen.getByRole("heading", { name: "Original title" }),
    ).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Reload preview" }),
    ).not.toBeNull();
  });

  it("renders document navigation in the header and Markdown in the main landmark", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents/1") {
          return Promise.resolve(
            Response.json({
              fileUrl: "file:///tmp/example.md",
              markdown: "# Title\n\nBody\n",
              title: "example.md",
            }),
          );
        }
        if (url === "/__sadoku/documents/1/comments") {
          return Promise.resolve(
            Response.json({
              comments: [],
              filePath: "/tmp/example.md",
            }),
          );
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));

    await screen.findByRole("link", { name: "example.md" });

    const brandIcon = screen.getByRole("img", { name: "Sadoku" });
    expect(brandIcon.getAttribute("src")).toBe("/assets/icon-512.png");
    const fileLink = screen.getByRole("link", { name: "example.md" });
    expect(fileLink.getAttribute("href")).toBe("file:///tmp/example.md");
    expect(
      screen.getByRole("navigation", { name: "Application actions" }),
    ).not.toBeNull();

    const header = screen.getByRole("banner");
    const main = screen.getByRole("main");
    expect(within(header).getByRole("img", { name: "Sadoku" })).toBe(brandIcon);
    expect(within(header).getByRole("link", { name: "example.md" })).toBe(
      fileLink,
    );
    expect(header.contains(main)).toBe(false);
    expect(within(main).getByRole("heading", { name: "Title" })).not.toBeNull();

    expect(within(header).queryByRole("tablist")).toBeNull();
    const actionBar = screen.getByRole("dialog", { name: "Document actions" });
    expect(within(actionBar).queryByRole("tablist")).toBeNull();
    const tabs = within(main).getByRole("tablist", {
      name: "Preview views",
    });
    const previewButton = within(tabs).getByRole("tab", { name: "Preview" });
    const commentsButton = within(tabs).getByRole("tab", {
      name: "Comments, 0 unresolved",
    });
    expect(commentsButton.querySelector('span[aria-hidden="true"]')).toBeNull();
    expect(previewButton.getAttribute("aria-selected")).toBe("true");
    expect(commentsButton.getAttribute("aria-selected")).toBe("false");
  });

  it("loads instructions only when opening the selected document dialog", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    const instructionRequests: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              { id: 1, relativePath: "first.md", title: "first.md" },
              { id: 2, relativePath: "second.md", title: "second.md" },
            ]),
          );
        }
        if (/^\/__sadoku\/documents\/[12]$/.test(url)) {
          const id = url.endsWith("2") ? 2 : 1;
          return Promise.resolve(
            Response.json({
              markdown: `# Document ${id}`,
              title: `document-${id}.md`,
            }),
          );
        }
        if (/^\/__sadoku\/documents\/[12]\/comments$/.test(url)) {
          return Promise.resolve(Response.json({ comments: [] }));
        }
        if (/^\/__sadoku\/documents\/[12]\/instructions$/.test(url)) {
          instructionRequests.push(url);
          return Promise.resolve(
            Response.json({
              instructions: [
                {
                  id: 1,
                  content: "Saved document guidance",
                  createdAt: "created",
                  updatedAt: "updated",
                },
              ],
            }),
          );
        }
        if (url === "/__sadoku/global-instructions") {
          return Promise.resolve(Response.json({ instructions: [] }));
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    expect(screen.queryByRole("button", { name: "Instructions" })).toBeNull();

    fireEvent.click(await screen.findByRole("treeitem", { name: "first.md" }));
    const firstActionBar = await screen.findByRole("dialog", {
      name: "Document actions",
    });
    expect(screen.getByRole("main").lastElementChild).toBe(
      screen.getByTestId("action-bar-spacer"),
    );
    expect(instructionRequests).toEqual([]);
    const documentHeader = screen.getByRole("region", {
      name: "Document header",
    });
    const titleActions = within(documentHeader).getByRole("group", {
      name: "Document title actions",
    });
    const documentTools = within(titleActions).getByRole("group", {
      name: "Document tools",
    });
    const documentToolNames = [
      "Instructions",
      "Memories",
      "Revisions",
      "Sync history",
      "Stale comments (0)",
    ];
    for (const name of documentToolNames) {
      expect(
        within(documentTools).getByRole("button", { name }),
      ).not.toBeNull();
      expect(within(firstActionBar).queryByRole("button", { name })).toBeNull();
    }
    const diffName = "Changes since previous snapshot";
    expect(
      within(firstActionBar).getByRole("button", { name: diffName }),
    ).not.toBeNull();
    expect(
      within(documentTools).queryByRole("button", { name: diffName }),
    ).toBeNull();
    expect(
      within(titleActions).getByRole("button", { name: "Set title" }),
    ).not.toBeNull();
    const tableOfContentsButton = within(firstActionBar).getByRole("button", {
      name: "Table of contents",
    });
    expect(
      tableOfContentsButton.querySelector("svg")?.getAttribute("aria-hidden"),
    ).toBe("true");

    fireEvent.click(
      screen.getByRole("tab", {
        name: "Comments, 0 unresolved",
      }),
    );
    await waitFor(() => {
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
      expect(screen.queryByTestId("action-bar-spacer")).toBeNull();
      expect(
        within(titleActions).getByRole("group", { name: "Document tools" }),
      ).toBe(documentTools);
      for (const name of documentToolNames) {
        expect(
          within(documentTools).getByRole("button", { name }),
        ).not.toBeNull();
      }
      expect(screen.queryByRole("button", { name: diffName })).toBeNull();
      expect(screen.getByRole("region", { name: "Document header" })).toBe(
        documentHeader,
      );
      expect(
        screen.getByRole("group", { name: "Document title actions" }),
      ).toBe(titleActions);
    });
    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));

    expect(
      await screen.findByRole("button", { name: "Table of contents" }),
    ).not.toBeNull();

    expect(instructionRequests).toEqual([]);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Instructions",
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Document instructions" }),
    ).not.toBeNull();
    await waitFor(() =>
      expect(instructionRequests).toEqual([
        "/__sadoku/documents/1/instructions",
      ]),
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Close document instructions",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Document instructions" }),
      ).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Instructions" }).textContent,
    ).toBe("");
    fireEvent.click(screen.getByRole("link", { name: "Documents" }));
    fireEvent.click(await screen.findByRole("treeitem", { name: "second.md" }));
    const secondInstructionsButton = await screen.findByRole("button", {
      name: "Instructions",
    });
    expect(secondInstructionsButton.textContent).toBe("");
    expect(instructionRequests).toEqual(["/__sadoku/documents/1/instructions"]);
    fireEvent.click(
      await screen.findByRole("button", { name: "Instructions" }),
    );
    await waitFor(() =>
      expect(instructionRequests).toEqual([
        "/__sadoku/documents/1/instructions",
        "/__sadoku/documents/2/instructions",
      ]),
    );
  });

  it.each([
    { label: "Show highlight boundaries", setting: "showHighlightBoundaries" },
    { label: "Wide layout", setting: "wideLayout" },
    { label: "Wide tables", setting: "wideTables" },
    { label: "Inline comments", setting: "inlineComments" },
  ])(
    "defaults $label off and saves and restores the toggle",
    async ({ label, setting }) => {
      vi.stubGlobal("EventSource", TestEventSource);
      let savedSettings: Record<string, unknown> = {};
      let failNextSave = setting === "wideLayout";
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url === "/__sadoku/settings") {
            if (init?.method === "PUT") {
              if (failNextSave) {
                failNextSave = false;
                return Promise.resolve(
                  new Response("Offline", { status: 503 }),
                );
              }
              savedSettings = {
                ...savedSettings,
                ...JSON.parse(String(init.body)),
              };
            }
            return Promise.resolve(Response.json(savedSettings));
          }
          if (url === "/__sadoku/documents") {
            return Promise.resolve(
              Response.json([
                { id: 1, relativePath: "test.md", title: "test.md" },
              ]),
            );
          }
          if (url === "/__sadoku/documents/1") {
            return Promise.resolve(
              Response.json({
                fileUrl: "file:///tmp/test.md",
                markdown: "# Title\n\nBody",
                title: "test.md",
              }),
            );
          }
          if (url.endsWith("/comments")) {
            return Promise.resolve(Response.json({ comments: [] }));
          }
          return Promise.resolve(new Response("Not found.", { status: 404 }));
        }),
      );
      const app = render(<App />);
      fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));
      await screen.findByText("Body");
      fireEvent.click(
        await screen.findByRole("button", { name: "Open settings" }),
      );
      const toggle = await screen.findByRole<HTMLInputElement>("checkbox", {
        name: label,
      });
      const appliedSetting = () =>
        setting === "inlineComments"
          ? String(
              document
                .querySelector(".review-layout")
                ?.hasAttribute("data-inline-comments"),
            )
          : document.documentElement.dataset[setting];
      expect(toggle.checked).toBe(false);
      expect(appliedSetting()).toBe("false");
      fireEvent.click(toggle);
      if (setting === "wideLayout") {
        await screen.findByText("Could not save settings");
        expect(toggle.checked).toBe(true);
        expect(savedSettings.wideLayout).toBeUndefined();
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      }
      await waitFor(() => expect(savedSettings[setting]).toBe(true));
      expect(appliedSetting()).toBe("true");
      app.unmount();

      render(<App />);
      await screen.findByText("Body");
      await waitFor(() => expect(appliedSetting()).toBe("true"));
      fireEvent.click(
        await screen.findByRole("button", { name: "Open settings" }),
      );
      const restored = await screen.findByRole<HTMLInputElement>("checkbox", {
        name: label,
      });
      expect(restored.checked).toBe(true);
      if (setting === "wideTables") {
        const wideLayout = screen.getByRole("checkbox", {
          name: "Wide layout",
        });
        fireEvent.click(wideLayout);
        await waitFor(() => {
          expect(savedSettings.wideLayout).toBe(true);
          expect(restored.disabled).toBe(true);
        });
        expect(savedSettings.wideTables).toBe(true);
        fireEvent.click(wideLayout);
        await waitFor(() => {
          expect(savedSettings.wideLayout).toBe(false);
          expect(restored.disabled).toBe(false);
        });
        expect(restored.checked).toBe(true);
      }
      fireEvent.click(restored);
      await waitFor(() => expect(savedSettings[setting]).toBe(false));
      expect(appliedSetting()).toBe("false");
    },
  );

  it("saves HTML comment visibility globally and restores it after remounting", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    let savedSettings: Record<string, unknown> = {};
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/__sadoku/settings") {
        if (init?.method === "PUT") {
          savedSettings = JSON.parse(String(init.body));
        }
        return Promise.resolve(Response.json(savedSettings));
      }
      if (url === "/__sadoku/documents") {
        return Promise.resolve(
          Response.json([
            { id: 1, relativePath: "first.md", title: "first.md" },
            { id: 2, relativePath: "second.md", title: "second.md" },
          ]),
        );
      }
      if (/^\/__sadoku\/documents\/[12]$/.test(url)) {
        return Promise.resolve(
          Response.json({
            fileUrl: `file:///tmp/${url.endsWith("1") ? "first" : "second"}.md`,
            markdown: "Before\n\n<!-- internal note -->\n\nAfter",
            title: url.endsWith("1") ? "first.md" : "second.md",
          }),
        );
      }
      if (url.endsWith("/comments")) {
        return Promise.resolve(
          Response.json({ comments: [], filePath: "/tmp/test.md" }),
        );
      }
      return Promise.resolve(new Response("Not found.", { status: 404 }));
    });
    vi.stubGlobal("fetch", fetch);
    const app = render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "first.md" }));
    expect(await screen.findByText("HTML COMMENT")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /HTML comments/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    const toggle = await screen.findByRole<HTMLInputElement>("checkbox", {
      name: "Show HTML comments",
    });
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    await waitFor(() => expect(savedSettings.showHtmlComments).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull(),
    );
    expect(screen.queryByText("HTML COMMENT")).toBeNull();
    expect(await screen.findByText("Before")).not.toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Documents" }));
    fireEvent.click(await screen.findByRole("treeitem", { name: "second.md" }));
    await screen.findByText("Before");
    expect(screen.queryByText("HTML COMMENT")).toBeNull();
    app.unmount();
    render(<App />);
    await screen.findByText("Before");
    expect(screen.queryByText("HTML COMMENT")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    const restored = await screen.findByRole<HTMLInputElement>("checkbox", {
      name: "Show HTML comments",
    });
    expect(restored.checked).toBe(false);
    fireEvent.click(restored);
    await waitFor(() => expect(savedSettings.showHtmlComments).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(await screen.findByText("HTML COMMENT")).not.toBeNull();
  });

  it("opens settings and selects and saves light and dark preview themes", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/__sadoku/documents") {
        return Promise.resolve(
          Response.json([{ id: 1, relativePath: "test.md", title: "test.md" }]),
        );
      }
      if (url === "/__sadoku/settings") {
        return Promise.resolve(
          Response.json(
            init?.method === "PUT"
              ? JSON.parse(String(init.body))
              : { theme: "light" },
          ),
        );
      }
      if (url === "/__sadoku/documents/1") {
        return Promise.resolve(
          Response.json({
            fileUrl: "file:///tmp/example.md",
            markdown: "```mermaid\ngraph TD\n  A --> B\n```\n",
            title: "example.md",
          }),
        );
      }
      if (url === "/__sadoku/documents/1/comments") {
        return Promise.resolve(
          Response.json({
            comments: [],
            filePath: "/tmp/example.md",
          }),
        );
      }
      return Promise.resolve(new Response("Not found.", { status: 404 }));
    });
    vi.stubGlobal("fetch", fetch);

    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));

    await screen.findByRole("link", { name: "example.md" });
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe("light"),
    );
    expect(document.documentElement.classList.contains("light")).toBe(true);
    await waitFor(() =>
      expect(initializeMermaid).toHaveBeenLastCalledWith({ theme: "default" }),
    );

    const settingsButton = screen.getByRole("button", {
      name: "Open settings",
    });
    const previewNavigation = screen.getByRole("navigation", {
      name: "Application actions",
    });
    expect(
      within(previewNavigation).getByRole("button", {
        name: "Open settings",
      }),
    ).toBe(settingsButton);
    expect(settingsButton.textContent).toBe("");
    expect(
      settingsButton.querySelector('svg[aria-hidden="true"]'),
    ).not.toBeNull();

    fireEvent.click(settingsButton);

    expect(
      await screen.findByRole("dialog", { name: "Settings" }),
    ).not.toBeNull();
    const themeSelect = screen.getByRole("combobox", { name: "Theme" });
    expect(themeSelect.textContent).toBe("Light");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("dialog", { name: "Settings" }),
      ),
    );
    const decreaseTextSize = screen.getByRole("button", {
      name: "Decrease text size",
    });
    const increaseTextSize = screen.getByRole("button", {
      name: "Increase text size",
    });
    const textSizeControls = screen.getByRole("group", {
      name: "Text size controls",
    });
    expect(textSizeControls.contains(decreaseTextSize)).toBe(true);
    expect(textSizeControls.contains(increaseTextSize)).toBe(true);
    expect(
      screen.queryByRole("button", {
        name: "Reset text size to 100%",
      }),
    ).toBeNull();
    expect(screen.getByText("100%")).not.toBeNull();

    fireEvent.click(increaseTextSize);
    expect(await screen.findByText("110%")).not.toBeNull();
    expect(
      document.documentElement.style.getPropertyValue("--sadoku-font-scale"),
    ).toBe("1.1");
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
        body: JSON.stringify({
          codeWrap: "scroll",
          excludedDirectories: [".git", "node_modules"],
          fontScale: 1.1,
          markdownExtensions: [".md", ".markdown"],
          maxDepth: 2,
          maxFiles: 20,
          showHighlightBoundaries: false,
          showHtmlComments: true,
          theme: "light",
        }),
        headers: { "content-type": "application/json" },
        method: "PUT",
      }),
    );
    expect((decreaseTextSize as HTMLButtonElement).disabled).toBe(false);

    const maxDepthInput = screen.getByRole("spinbutton", {
      name: "Maximum depth",
    });
    const maxFilesInput = screen.getByRole("spinbutton", {
      name: "Maximum files",
    });
    const directoryDiscovery = screen.getByRole("group", {
      name: "Directory discovery",
    });
    expect(
      within(directoryDiscovery).getByRole("spinbutton", {
        name: "Maximum depth",
      }),
    ).toBe(maxDepthInput);
    expect(
      within(directoryDiscovery).getByRole("spinbutton", {
        name: "Maximum files",
      }),
    ).toBe(maxFilesInput);
    expect((maxDepthInput as HTMLInputElement).value).toBe("2");
    expect((maxFilesInput as HTMLInputElement).value).toBe("20");

    fireEvent.change(maxDepthInput, { target: { value: "4" } });
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
        body: JSON.stringify({
          codeWrap: "scroll",
          excludedDirectories: [".git", "node_modules"],
          fontScale: 1.1,
          markdownExtensions: [".md", ".markdown"],
          maxDepth: 4,
          maxFiles: 20,
          showHighlightBoundaries: false,
          showHtmlComments: true,
          theme: "light",
        }),
        headers: { "content-type": "application/json" },
        method: "PUT",
      }),
    );

    fireEvent.change(maxFilesInput, { target: { value: "100" } });
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
        body: JSON.stringify({
          codeWrap: "scroll",
          excludedDirectories: [".git", "node_modules"],
          fontScale: 1.1,
          markdownExtensions: [".md", ".markdown"],
          maxDepth: 4,
          maxFiles: 100,
          showHighlightBoundaries: false,
          showHtmlComments: true,
          theme: "light",
        }),
        headers: { "content-type": "application/json" },
        method: "PUT",
      }),
    );

    fireEvent.click(themeSelect);
    fireEvent.click(await screen.findByRole("option", { name: "Dark" }));
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe("dark"),
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(screen.getByRole("dialog", { name: "Settings" })).not.toBeNull();
    expect(themeSelect.textContent).toBe("Dark");
    await waitFor(() =>
      expect(initializeMermaid).toHaveBeenLastCalledWith({ theme: "dark" }),
    );
    expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
      body: JSON.stringify({
        codeWrap: "scroll",
        excludedDirectories: [".git", "node_modules"],
        fontScale: 1.1,
        markdownExtensions: [".md", ".markdown"],
        maxDepth: 4,
        maxFiles: 100,
        showHighlightBoundaries: false,
        showHtmlComments: true,
        theme: "dark",
      }),
      headers: { "content-type": "application/json" },
      method: "PUT",
    });

    fireEvent.click(themeSelect);
    fireEvent.click(await screen.findByRole("option", { name: "Light" }));
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe("light"),
    );
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("light");
    await waitFor(() =>
      expect(initializeMermaid).toHaveBeenLastCalledWith({ theme: "default" }),
    );
    expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
      body: JSON.stringify({
        codeWrap: "scroll",
        excludedDirectories: [".git", "node_modules"],
        fontScale: 1.1,
        markdownExtensions: [".md", ".markdown"],
        maxDepth: 4,
        maxFiles: 100,
        showHighlightBoundaries: false,
        showHtmlComments: true,
        theme: "light",
      }),
      headers: { "content-type": "application/json" },
      method: "PUT",
    });

    const excludedDirectoriesInput = screen.getByRole("textbox", {
      name: "Excluded directories",
    });
    expect((excludedDirectoriesInput as HTMLInputElement).value).toBe("");
    expect(screen.getByText(".git")).not.toBeNull();
    expect(screen.getByText("node_modules")).not.toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete tag node_modules",
      }),
    );
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
        body: JSON.stringify({
          codeWrap: "scroll",
          excludedDirectories: [".git"],
          fontScale: 1.1,
          markdownExtensions: [".md", ".markdown"],
          maxDepth: 4,
          maxFiles: 100,
          showHighlightBoundaries: false,
          showHtmlComments: true,
          theme: "light",
        }),
        headers: { "content-type": "application/json" },
        method: "PUT",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(settingsButton));
  });

  it("persists and switches code block wrapping", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/__sadoku/documents") {
        return Promise.resolve(
          Response.json([{ id: 1, relativePath: "test.md", title: "test.md" }]),
        );
      }
      if (url === "/__sadoku/settings") {
        return Promise.resolve(
          Response.json(
            init?.method === "PUT"
              ? {
                  codeWrap: JSON.parse(String(init.body)).codeWrap,
                  excludedDirectories: [".git", "node_modules"],
                }
              : {
                  codeWrap: "wrap",
                  excludedDirectories: [".git", "node_modules"],
                },
          ),
        );
      }
      if (url === "/__sadoku/documents/1") {
        return Promise.resolve(
          Response.json({
            fileUrl: "file:///tmp/example.md",
            markdown: "```txt\n日本語の長いコードブロック\n```\n",
            title: "example.md",
          }),
        );
      }
      if (url === "/__sadoku/documents/1/comments") {
        return Promise.resolve(
          Response.json({
            comments: [],
            filePath: "/tmp/example.md",
          }),
        );
      }
      return Promise.resolve(new Response("Not found.", { status: 404 }));
    });
    vi.stubGlobal("fetch", fetch);

    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));

    const code = (
      await screen.findByText("日本語の長いコードブロック")
    ).closest("code")!;
    expect(code.parentElement?.tagName).toBe("PRE");
    expect(document.documentElement.dataset.codeWrap).toBe("wrap");

    expect(
      screen.queryByRole("button", { name: "Wrap code blocks" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    const wrapSwitch = await screen.findByRole("checkbox", {
      name: "Wrap code blocks",
    });
    expect((wrapSwitch as HTMLInputElement).checked).toBe(true);
    fireEvent.click(wrapSwitch);

    await waitFor(() =>
      expect(document.documentElement.dataset.codeWrap).toBe("scroll"),
    );
    expect(fetch).toHaveBeenCalledWith("/__sadoku/settings", {
      body: JSON.stringify({
        codeWrap: "scroll",
        excludedDirectories: [".git", "node_modules"],
        fontScale: 1,
        markdownExtensions: [".md", ".markdown"],
        maxDepth: 2,
        maxFiles: 20,
        showHighlightBoundaries: false,
        showHtmlComments: true,
        theme: "light",
      }),
      headers: { "content-type": "application/json" },
      method: "PUT",
    });
    expect((wrapSwitch as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole("dialog", { name: "Settings" })).not.toBeNull();
  });

  it("replies to and resolves stale threads from the preview dialog", async () => {
    vi.stubGlobal("EventSource", TestEventSource);
    const timestamp = "2026-06-05T00:00:00.000Z";
    let staleComment = create(CommentSchema, {
      id: 2n,
      body: "Stale comment.",
      author: { type: "human" },
      createdAt: timestamp,
      updatedAt: timestamp,
      startLine: 5,
      endLine: 5,
      originalStartLine: 7,
      originalEndLine: 8,
      sourceHash: "stale",
      sourceText: "Old body",
      stale: true,
    });
    let failResolve = true;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/__sadoku/documents") {
          return Promise.resolve(
            Response.json([
              {
                id: 1,
                relativePath: "test.md",
                title: "test.md",
              },
            ]),
          );
        }
        if (url === "/__sadoku/documents/1") {
          return Promise.resolve(
            Response.json({
              fileUrl: "file:///tmp/example.md",
              markdown: "# Title\n\nBody\n",
              title: "example.md",
            }),
          );
        }
        if (url === "/__sadoku/documents/1/comments") {
          return Promise.resolve(
            Response.json({
              comments: [
                {
                  body: "Active comment.",
                  author: { type: "human" },
                  createdAt: "2026-06-05T00:00:00.000Z",
                  id: 1,
                  endLine: 3,
                  originalEndLine: 3,
                  originalStartLine: 3,
                  startLine: 3,
                  resolved: false,
                  sourceHash: 1,
                  sourceText: "Body",
                  stale: false,
                  updatedAt: "2026-06-05T00:00:00.000Z",
                },
                toJson(CommentSchema, staleComment),
                {
                  body: "Resolved comment.",
                  author: { type: "human" },
                  createdAt: "2026-06-05T00:00:00.000Z",
                  id: 3,
                  endLine: 3,
                  originalEndLine: 3,
                  originalStartLine: 3,
                  startLine: 3,
                  resolved: true,
                  resolvedAt: "2026-06-05T00:01:00.000Z",
                  sourceHash: 1,
                  sourceText: "Body",
                  stale: false,
                  updatedAt: "2026-06-05T00:01:00.000Z",
                },
              ],
              filePath: "/tmp/example.md",
            }),
          );
        }
        if (
          url === "/__sadoku/documents/1/comments/2/replies" &&
          init?.method === "POST"
        ) {
          expect(init.body).toBe(
            JSON.stringify({ body: "Reviewed the history." }),
          );
          staleComment = create(CommentSchema, {
            ...staleComment,
            replies: [
              create(CommentReplySchema, {
                id: 4n,
                author: { type: "human" },
                body: "Reviewed the history.",
                createdAt: timestamp,
                updatedAt: timestamp,
              }),
            ],
          });
          return Promise.resolve(
            Response.json(toJson(CommentSchema, staleComment)),
          );
        }
        if (
          url === "/__sadoku/documents/1/comments/2/resolve" &&
          init?.method === "POST"
        ) {
          if (failResolve) {
            failResolve = false;
            return Promise.resolve(new Response(null, { status: 500 }));
          }
          staleComment = create(CommentSchema, {
            ...staleComment,
            resolved: true,
          });
          return Promise.resolve(
            Response.json(toJson(CommentSchema, staleComment)),
          );
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );

    render(<App />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "test.md" }));

    await waitFor(() =>
      expect(screen.getByText("Active comment.")).not.toBeNull(),
    );
    expect(screen.queryByText("Stale comment.")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Stale comments (1)" }));
    const staleDialog = await screen.findByRole("dialog", {
      name: "Stale comments",
    });
    const staleThreads = within(staleDialog).getAllByRole("listitem");
    expect(staleThreads).toHaveLength(1);
    const staleCard = within(within(staleThreads[0]).getByRole("article"));
    expect(staleCard.getByText("Stale comment.")).not.toBeNull();
    expect(staleCard.getByText("Old body")).not.toBeNull();
    expect(staleCard.getByText("Originally lines 7-8")).not.toBeNull();
    expect(staleCard.getByText("Stale")).not.toBeNull();
    fireEvent.click(staleCard.getByRole("button", { name: "Reply" }));
    fireEvent.change(staleCard.getByRole("textbox", { name: "Reply body" }), {
      target: { value: "Reviewed the history." },
    });
    fireEvent.click(staleCard.getByRole("button", { name: "Add reply" }));
    expect(await staleCard.findByText("Reviewed the history.")).not.toBeNull();

    fireEvent.click(await staleCard.findByRole("button", { name: "Resolve" }));
    expect(
      await staleCard.findByText("Failed to resolve comment: 500"),
    ).not.toBeNull();
    fireEvent.click(staleCard.getByRole("button", { name: "Resolve" }));
    expect(
      await within(staleDialog).findByText("No stale comments."),
    ).not.toBeNull();
    fireEvent.click(
      within(staleDialog).getByRole("button", { name: "Close stale comments" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Stale comments" }),
      ).toBeNull(),
    );

    const commentsButton = screen.getByRole("tab", {
      name: "Comments, 1 unresolved",
    });
    expect(
      commentsButton.querySelector('span[aria-hidden="true"]')?.textContent,
    ).toBe("1");
    expect(
      screen.getByRole("button", { name: "Stale comments (0)" }),
    ).not.toBeNull();
    fireEvent.click(commentsButton);

    expect(await screen.findByText("Active comment.")).not.toBeNull();
    expect(screen.queryByText("Stale comment.")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Resolved" }));
    expect(await screen.findByText("Stale comment.")).not.toBeNull();
    expect(screen.getByText("Reviewed the history.")).not.toBeNull();
    expect(screen.getByText("Old body")).not.toBeNull();
  });
});
