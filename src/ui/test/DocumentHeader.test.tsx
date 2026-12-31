import type { ComponentProps, FunctionComponent } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentActionBar } from "../components/DocumentActionBar";
import { DocumentHeader } from "../components/DocumentHeader";
import { DocumentNavigation } from "../components/DocumentNavigation";
import { DocumentTitle } from "../components/DocumentTitle";
import { TableOfContents } from "../pages/markdown/TableOfContents";
import { cleanup, fireEvent, render, screen, within } from "./testUtils";

// Observe the real memoized components' render functions, rather than DOM reuse.
const titleComponent = DocumentTitle as typeof DocumentTitle & {
  type: FunctionComponent<ComponentProps<typeof DocumentTitle>>;
};
const tocComponent = TableOfContents as typeof TableOfContents & {
  type: FunctionComponent<ComponentProps<typeof TableOfContents>>;
};
const documentTools = {
  diff: { state: { status: "unavailable" as const }, onToggle: () => {} },
  memoryCount: 0,
  onOpenInstructions: () => {},
  onOpenMemories: () => {},
  onOpenRevisions: () => {},
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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
        documentId={1}
        staleComments={[]}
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
      diff={documentTools.diff}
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
