import {
  act,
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
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentActionBar } from "../components/DocumentActionBar";
import type { StaleComment } from "../models/comment";

vi.mock("../hooks/useComments", () => ({
  useCommentActions: () => createCommentActions(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DocumentActionBar", () => {
  it("reserves space for the measured bar height and follows wrapping changes", () => {
    const measurements = new Set<() => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(readonly callback: ResizeObserverCallback) {}
        notify = () => this.callback([], this as unknown as ResizeObserver);
        observe(target: Element) {
          if (target.getAttribute("aria-label") === "Document actions") {
            measurements.add(this.notify);
          }
        }
        unobserve() {
          measurements.delete(this.notify);
        }
        disconnect() {
          measurements.delete(this.notify);
        }
      },
    );
    const { unmount } = render(
      <DocumentActionBar
        documentId={1}
        staleComments={[]}
        markdown="# Introduction"
        memoryCount={0}
        onOpenInstructions={() => {}}
        onOpenMemories={() => {}}
        onOpenRevisions={() => {}}
      />,
    );
    const bar = screen.getByRole("dialog", { name: "Document actions" });
    const spacer = screen.getByTestId("action-bar-spacer");
    let height = 56;
    vi.spyOn(bar, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, 420, height),
    );
    expect(measurements.size).toBeGreaterThan(0);
    for (const nextHeight of [56, 112, 148, 56]) {
      height = nextHeight;
      act(() => measurements.forEach((notify) => notify()));
      expect(getComputedStyle(spacer).height).toBe(`${height}px`);
    }
    unmount();
    expect(measurements.size).toBe(0);
  });

  it("renders accessible icon actions with stable names, badges, and tooltips", async () => {
    const onOpenInstructions = vi.fn();
    const onOpenMemories = vi.fn();
    const onOpenRevisions = vi.fn();
    render(
      <DocumentActionBar
        documentId={1}
        staleComments={[]}
        markdown="# Introduction"
        memoryCount={12}
        onOpenInstructions={onOpenInstructions}
        onOpenMemories={onOpenMemories}
        onOpenRevisions={onOpenRevisions}
      />,
    );

    expect(screen.queryByRole("button", { name: "Tags" })).toBeNull();
    const instructions = screen.getByRole("button", { name: "Instructions" });
    const memories = screen.getByRole("button", { name: "Memories" });
    expect(screen.queryByRole("button", { name: /HTML comments/ })).toBeNull();
    expect(instructions.textContent).toBe("");
    expect(memories.textContent).toBe("12");
    expect(
      instructions.querySelector('svg[aria-hidden="true"]'),
    ).not.toBeNull();
    expect(memories.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    fireEvent.pointerEnter(memories);
    expect((await screen.findByRole("tooltip")).textContent).toBe("Memories");
    fireEvent.pointerLeave(memories);
    fireEvent.click(instructions);
    fireEvent.click(memories);
    fireEvent.click(screen.getByRole("button", { name: "Revisions" }));
    expect(onOpenInstructions).toHaveBeenCalledOnce();
    expect(onOpenMemories).toHaveBeenCalledOnce();
    expect(onOpenRevisions).toHaveBeenCalledOnce();
  });
});

it("keeps a single table of contents and its open state when the bar updates", async () => {
  const bar = (count: number) => (
    <DocumentActionBar
      documentId={1}
      staleComments={[]}
      markdown="# Introduction"
      memoryCount={count}
      onOpenInstructions={() => {}}
      onOpenMemories={() => {}}
      onOpenRevisions={() => {}}
    />
  );
  const { rerender } = render(bar(0));
  const trigger = screen.getByRole("button", { name: "Table of contents" });
  fireEvent.click(trigger);
  const contents = await screen.findByRole("navigation", {
    name: "Table of contents",
  });
  rerender(bar(3));
  expect(
    screen.getAllByRole("button", { name: "Table of contents", hidden: true }),
  ).toEqual([trigger]);
  expect(screen.getByRole("navigation", { name: "Table of contents" })).toBe(
    contents,
  );
  expect(screen.getByRole("treeitem", { name: "Introduction" })).not.toBeNull();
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
  const bar = (staleComments: StaleComment[]) => (
    <DocumentActionBar
      documentId={1}
      markdown="# Introduction"
      memoryCount={0}
      onOpenInstructions={() => {}}
      onOpenMemories={() => {}}
      onOpenRevisions={() => {}}
      staleComments={staleComments}
    />
  );
  const { rerender } = render(
    bar([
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
  const trigger = screen.getByRole("button", { name: "Stale comments (1)" });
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

  rerender(bar([]));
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
