import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveComment } from "../models/comment";
import { createComment, fireEvent, screen, waitFor, within } from "./testUtils";
import { renderMarkdown } from "./markdownPreviewTestUtils";

afterEach(() => vi.restoreAllMocks());

const markdown = "| Name | Count |\n| --- | ---: |\n| One | 1 |\n| Two | 2 |";

describe("MarkdownPreview table comments", () => {
  it("floats actions outside the table on small screens and clears them on Escape", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query.includes("0px"),
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => true,
    }));
    const { container } = renderMarkdown(markdown);
    const cell = screen.getByRole("cell", { name: "One" });
    fireEvent.click(cell);
    const actions = await screen.findByLabelText("Comment actions");
    expect(
      within(actions).getByLabelText("Add comment on line 3"),
    ).not.toBeNull();
    expect(screen.getByRole("table").querySelector("button")).toBeNull();
    expect(cell.textContent).toBe("One");
    expect(container.contains(actions)).toBe(false);
    fireEvent.keyDown(actions, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByLabelText("Comment actions")).toBeNull(),
    );
  });

  it("opens the row composer from floating actions", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query.includes("0px"),
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => true,
    }));
    renderMarkdown(markdown);
    fireEvent.click(screen.getByRole("cell", { name: "Two" }));
    const actions = await screen.findByLabelText("Comment actions");
    fireEvent.click(within(actions).getByLabelText("Add comment on line 4"));
    expect(
      await screen.findByRole("textbox", { name: "Comment body" }),
    ).not.toBeNull();
    expect(screen.queryByLabelText("Comment actions")).toBeNull();
  });

  it.each([
    ["columnheader", "Name", 1],
    ["cell", "One", 3],
    ["cell", "2", 4],
  ])("comments on the selected %s %s", async (role, name, line) => {
    const onCreateComment = vi.fn(async () => {});
    renderMarkdown(markdown, [], { onCreateComment });
    const cell = screen.getByRole(role, { name });
    const row = cell.closest("tr")!;
    expect(row.getAttribute("data-source-line")).toBe(String(line));
    expect(row.getAttribute("data-source-end-line")).toBe(String(line));

    fireEvent.click(cell);
    fireEvent.click(screen.getByLabelText(`Add comment on line ${line}`));
    const textbox = screen.getByRole("textbox", { name: "Comment body" });
    expect(textbox.closest("aside")?.getAttribute("aria-label")).toBe(
      "Comments",
    );
    expect(textbox.closest("table")).toBeNull();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    expect(screen.getAllByRole("table")).toHaveLength(1);
    fireEvent.change(textbox, { target: { value: "Review this row." } });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(
        line,
        "Review this row.",
        line,
      ),
    );
  });

  it.each([
    ["One", "Two", 3, 4],
    ["Two", "One", 3, 4],
    ["Name", "Two", 1, 4],
  ])("selects a range from %s to %s", async (first, last, start, end) => {
    const onCreateComment = vi.fn(async () => {});
    renderMarkdown(markdown, [], { onCreateComment });
    fireEvent.click(screen.getByText(first));
    const lastCell = screen.getByText(last);
    expect(fireEvent.mouseDown(lastCell, { shiftKey: true })).toBe(false);
    fireEvent.click(lastCell, { shiftKey: true });
    const button = screen.getByLabelText(
      `Add comment on lines ${start}-${end}`,
    );
    expect(button.closest("tr")).toBeNull();
    fireEvent.click(button);
    fireEvent.change(screen.getByRole("textbox", { name: "Comment body" }), {
      target: { value: "Review these rows." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    await waitFor(() =>
      expect(onCreateComment).toHaveBeenCalledWith(
        start,
        "Review these rows.",
        end,
      ),
    );
  });

  it("uses only the selected row for raw Markdown and edit suggestions", async () => {
    renderMarkdown(markdown);
    fireEvent.click(screen.getByRole("cell", { name: "One" }));
    fireEvent.click(screen.getByLabelText("View raw Markdown for line 3"));
    const dialog = await screen.findByRole("dialog", {
      name: "Raw Markdown — line 3",
    });
    expect(within(dialog).getByText("| One | 1 |")).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByLabelText("Add comment on line 3"));
    fireEvent.click(screen.getByRole("button", { name: "Suggest edit" }));
    expect(
      (
        screen.getByRole("textbox", {
          name: "Comment body",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("```suggest\n| One | 1 |\n```");
  });

  it("anchors row, separator and legacy whole-table comments without duplicates", () => {
    const comments = [
      createComment({ id: 1, startLine: 3, endLine: 3, body: "Row comment" }),
      createComment({
        id: 2,
        startLine: 1,
        endLine: 4,
        body: "Whole table comment",
      }),
      createComment({
        id: 3,
        startLine: 2,
        endLine: 2,
        body: "Separator comment",
      }),
    ] as ActiveComment[];
    const { container } = renderMarkdown(markdown, comments);
    for (const body of [
      "Row comment",
      "Whole table comment",
      "Separator comment",
    ]) {
      expect(screen.getAllByText(body)).toHaveLength(1);
    }
    expect(
      screen
        .getByText("Row comment")
        .closest("[data-margin-card]")
        ?.getAttribute("data-margin-card"),
    ).toBe("current-3");
    expect(
      screen
        .getByText("Whole table comment")
        .closest("[data-margin-card]")
        ?.getAttribute("data-margin-card"),
    ).toBe("current-4");
    expect(
      screen
        .getByText("Separator comment")
        .closest("[data-margin-card]")
        ?.getAttribute("data-margin-card"),
    ).toBe("current-1");
    expect(
      container.querySelectorAll(
        "table > div, thead > div, tbody > div, tr > div",
      ),
    ).toHaveLength(0);
  });

  it("highlights only the visible table as it scrolls into the left margin", () => {
    const { container } = renderMarkdown(markdown);
    const table = screen.getByRole("table");
    const scrollArea = screen.getByRole("group", { name: "Scrollable table" });
    vi.spyOn(
      container.querySelector(".markdown-preview")!,
      "getBoundingClientRect",
    ).mockReturnValue(new DOMRect(240, 0, 880, 300));
    vi.spyOn(scrollArea, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1312, 300),
    );
    const tableBounds = vi
      .spyOn(table, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(240, 0, 1500, 300));
    fireEvent.mouseOver(screen.getByText("One"));
    expect(
      container
        .querySelector(".markdown-range-highlight-hover")
        ?.getAttribute("data-start-line"),
    ).toBe("3");
    fireEvent.click(screen.getByText("Two"));
    const highlight = container.querySelector<HTMLElement>(
      ".markdown-range-highlight-selection",
    );
    expect(highlight?.getAttribute("data-start-line")).toBe("4");
    expect(highlight?.getAttribute("data-end-line")).toBe("4");
    expect(highlight?.style.left).toBe("");
    expect(highlight?.style.right).toBe("-192px");

    tableBounds.mockReturnValue(new DOMRect(-100, 0, 1500, 300));
    fireEvent.scroll(scrollArea);
    expect(highlight?.style.left).toBe("-240px");
    expect(highlight?.style.right).toBe("-192px");
    expect(screen.getByRole("table")).toBe(table);
  });
});
