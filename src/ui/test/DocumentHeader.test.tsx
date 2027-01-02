import type { ComponentProps, FunctionComponent } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentActionBar } from "../components/DocumentActionBar";
import { DocumentHeader } from "../components/DocumentHeader";
import { DocumentNavigation } from "../components/DocumentNavigation";
import { DocumentTitle } from "../components/DocumentTitle";
import { TableOfContents } from "../pages/markdown/TableOfContents";
import type { StaleComment } from "../models/comment";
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

vi.mock("../hooks/useComments", () => ({
  useCommentActions: () => createCommentActions(),
}));

// Observe the real memoized components' render functions, rather than DOM reuse.
const titleComponent = DocumentTitle as typeof DocumentTitle & {
  type: FunctionComponent<ComponentProps<typeof DocumentTitle>>;
};
const tocComponent = TableOfContents as typeof TableOfContents & {
  type: FunctionComponent<ComponentProps<typeof TableOfContents>>;
};
const documentTools = {
  markdown: "# Introduction",
  memoryCount: 0,
  onOpenInstructions: () => {},
  onOpenMemories: () => {},
  onOpenRevisions: () => {},
  staleComments: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("updates view controls without rendering the title or table of contents again", () => {
  const titleRender = vi.spyOn(titleComponent, "type");
  const tocRender = vi.spyOn(tocComponent, "type");
  const header = (
    view: "preview" | "comments",
    title = "Guide",
    markdown = "# Introduction",
  ) => (
    <>
      <DocumentHeader
        {...documentTools}
        documentId={1}
        markdown={markdown}
        title={title}
        onOpenTags={() => {}}
        tags={[]}
        trailingAction={
          <DocumentNavigation
            onChangeView={() => {}}
            staleCommentCount={0}
            unresolvedCommentCount={0}
            view={view}
          />
        }
      />
      <DocumentActionBar
        diff={{ state: { status: "unavailable" }, onToggle: () => {} }}
        markdown={markdown}
      />
    </>
  );
  const { rerender } = render(header("preview"));
  const titleCalls = titleRender.mock.calls.length;
  const tocCalls = tocRender.mock.calls.length;
  expect(titleCalls).toBeGreaterThan(0);
  expect(tocCalls).toBeGreaterThan(0);
  const tocButton = screen.getByRole("button", { name: "Table of contents" });

  rerender(header("comments"));
  expect(
    screen
      .getByRole("tab", { name: "Comments, 0 unresolved" })
      .getAttribute("aria-selected"),
  ).toBe("true");
  expect(screen.getByRole("button", { name: "Table of contents" })).toBe(
    tocButton,
  );
  expect(titleRender).toHaveBeenCalledTimes(titleCalls);
  expect(tocRender).toHaveBeenCalledTimes(tocCalls);

  rerender(header("preview"));
  expect(titleRender).toHaveBeenCalledTimes(titleCalls);
  expect(tocRender).toHaveBeenCalledTimes(tocCalls);

  rerender(header("preview", "Updated guide", "# Updated introduction"));
  expect(screen.getByRole("heading", { name: "Updated guide" })).toBeTruthy();
  expect(titleRender.mock.calls.length).toBeGreaterThan(titleCalls);
  expect(tocRender.mock.calls.length).toBeGreaterThan(tocCalls);
  expect(
    within(
      screen.getByRole("group", { name: "Document title actions" }),
    ).getByRole("button", { name: "Edit title" }),
  ).toBeTruthy();
});

it("shows tags below the title and keeps the editor available without tags", () => {
  const onOpenTags = vi.fn();
  const header = (tags: ComponentProps<typeof DocumentHeader>["tags"]) => (
    <DocumentHeader
      {...documentTools}
      documentId={1}
      title="Guide"
      tags={tags}
      onOpenTags={onOpenTags}
    />
  );
  const { rerender } = render(
    header([
      { id: 1, name: "reviewed", backgroundColor: "#3182ce" },
      { id: 2, name: "documentation", backgroundColor: "#38a169" },
    ]),
  );
  const region = screen.getByRole("region", { name: "Document header" });
  const tags = within(region).getByRole("group", { name: "Document tags" });
  expect(within(tags).getByText("reviewed")).toBeTruthy();
  expect(within(tags).getByText("documentation")).toBeTruthy();
  expect(
    within(region)
      .getByRole("heading", { name: "Guide" })
      .compareDocumentPosition(tags) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.click(within(tags).getByRole("button", { name: "Edit tags" }));
  expect(onOpenTags).toHaveBeenCalledOnce();

  rerender(header([]));
  expect(screen.queryByText("reviewed")).toBeNull();
  expect(screen.queryByText("documentation")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add tags" }));
  expect(onOpenTags).toHaveBeenCalledTimes(2);
});

it("renders accessible document tools with stable names, badges, and tooltips", async () => {
  const onOpenInstructions = vi.fn();
  const onOpenMemories = vi.fn();
  const onOpenRevisions = vi.fn();
  render(
    <DocumentHeader
      markdown="# Introduction"
      staleComments={[]}
      documentId={1}
      memoryCount={12}
      onOpenInstructions={onOpenInstructions}
      onOpenMemories={onOpenMemories}
      onOpenRevisions={onOpenRevisions}
      onOpenTags={() => {}}
      tags={[]}
    />,
  );

  const tools = within(screen.getByRole("group", { name: "Document tools" }));
  const instructions = tools.getByRole("button", { name: "Instructions" });
  const memories = tools.getByRole("button", { name: "Memories" });
  expect(instructions.textContent).toBe("");
  expect(memories.textContent).toBe("12");
  expect(instructions.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(memories.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

  fireEvent.pointerEnter(memories);
  expect((await screen.findByRole("tooltip")).textContent).toBe("Memories");
  fireEvent.pointerLeave(memories);
  fireEvent.click(instructions);
  fireEvent.click(memories);
  fireEvent.click(tools.getByRole("button", { name: "Revisions" }));
  expect(onOpenInstructions).toHaveBeenCalledOnce();
  expect(onOpenMemories).toHaveBeenCalledOnce();
  expect(onOpenRevisions).toHaveBeenCalledOnce();
});

it("keeps the stale comments dialog open through menus and refresh and restores focus on Escape", async () => {
  // Give the positioner a visible anchor in jsdom so it can detect clipping.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return this.getAttribute("aria-label")?.startsWith("More actions")
        ? new DOMRect(100, 100, 32, 32)
        : new DOMRect(0, 0, 800, 600);
    },
  );
  const header = (staleComments: StaleComment[]) => (
    <DocumentHeader
      {...documentTools}
      documentId={1}
      tags={[]}
      onOpenTags={() => {}}
      staleComments={staleComments}
    />
  );
  const { rerender } = render(
    header([
      {
        ...createComment({
          body: "[Review details](https://example.com/)",
          replies: [
            createCommentReply({
              author: { type: "bot" },
              body: "Still relevant.",
              reviewRequested: true,
            }),
          ],
        }),
        state: "stale",
      },
    ]),
  );
  const tools = within(screen.getByRole("group", { name: "Document tools" }));
  const trigger = tools.getByRole("button", { name: "Stale comments (1)" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Stale comments" });
  await waitFor(() => expect(document.activeElement).toBe(dialog));
  expect(
    within(dialog).getByRole("link", { name: "Review details" }),
  ).not.toBeNull();
  const reply = within(within(dialog).getByRole("article", { name: "Reply" }));
  expect(reply.getByText("Still relevant.")).not.toBeNull();
  expect(reply.getByText("Bot")).not.toBeNull();
  expect(reply.getByText("Review requested")).not.toBeNull();
  const threadActions = within(dialog).getByRole("button", {
    name: "More actions",
  });
  fireEvent.click(threadActions);
  const threadMenu = within(await within(dialog).findByRole("menu"));
  expect(
    threadMenu.getByRole("menuitem", { name: "Copy comment" }),
  ).not.toBeNull();
  expect(threadMenu.getByRole("menuitem", { name: "Edit" })).not.toBeNull();
  fireEvent.click(threadMenu.getByRole("menuitem", { name: "Delete" }));
  const confirm = await screen.findByRole("alertdialog", {
    name: "Delete comment?",
  });
  fireEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByRole("dialog", { name: "Stale comments" })).toBe(dialog);

  fireEvent.click(
    reply.getByRole("button", { name: "More actions for reply" }),
  );
  const replyMenu = await within(dialog).findByRole("menu");
  expect(
    within(replyMenu).getByRole("menuitem", { name: "Copy reply" }),
  ).not.toBeNull();
  expect(
    within(replyMenu).getByRole("menuitem", { name: "Edit" }),
  ).not.toBeNull();
  expect(
    within(replyMenu).getByRole("menuitem", { name: "Delete" }),
  ).not.toBeNull();
  fireEvent.keyDown(replyMenu, { key: "Escape" });
  await waitFor(() => expect(within(dialog).queryByRole("menu")).toBeNull());
  expect(screen.getByRole("dialog", { name: "Stale comments" })).toBe(dialog);

  rerender(header([]));
  expect(within(dialog).getByText("No stale comments.")).not.toBeNull();
  expect(within(dialog).queryByRole("list")).toBeNull();
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Stale comments" })).toBeNull(),
  );
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(screen.getByRole("button", { name: "Stale comments (0)" })).toBe(
    trigger,
  );
});
