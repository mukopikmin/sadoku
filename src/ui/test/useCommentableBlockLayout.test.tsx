import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCommentableRanges,
  measureRangeHighlightLayouts,
  useCommentableBlockLayout,
  useRangeHighlightLayouts,
} from "../markdown/commentable/useCommentableBlockLayout";
import type { RangeHighlight } from "../markdown/commentable/commentRanges";
import { act, cleanup, render, screen, waitFor } from "./domTestUtils";

const mockRect = (top: number, bottom: number): DOMRect => ({
  bottom,
  height: bottom - top,
  left: 0,
  right: 800,
  top,
  width: 800,
  x: 0,
  y: top,
  toJSON: () => ({}),
});

const originalResizeObserver = globalThis.ResizeObserver;
const resizeObservers: RecordingResizeObserver[] = [];

class RecordingResizeObserver {
  readonly disconnect = vi.fn();
  readonly observe = vi.fn();
  readonly unobserve = vi.fn();

  constructor(readonly callback: ResizeObserverCallback) {
    resizeObservers.push(this);
  }
}

const LayoutHarness = ({
  ranges,
  hover,
}: {
  ranges: RangeHighlight[];
  hover?: { startLine: number; endLine: number };
}) => {
  const previewRef = useRef<HTMLDivElement>(null);
  const { commentableRanges } = useCommentableBlockLayout(previewRef);
  const rangeHighlightLayouts = useRangeHighlightLayouts(
    previewRef,
    ranges,
    hover,
  );

  return (
    <div
      data-layouts={JSON.stringify(rangeHighlightLayouts)}
      data-lines={commentableRanges.map((block) => block.startLine).join(",")}
      data-testid="preview"
      ref={previewRef}
    >
      <div
        className="commentable-block"
        data-source-end-line="2"
        data-source-line="1"
      >
        <div className="commentable-content" data-testid="first">
          <div className="comment-thread" data-testid="nested-thread" />
        </div>
      </div>
      <div className="commentable-block" data-source-line="4">
        <div className="commentable-content" data-testid="second" />
      </div>
      <div className="commentable-table" data-testid="table">
        <table>
          <tbody>
            <tr
              className="commentable-block commentable-content"
              data-source-line="5"
              data-testid="row"
            >
              <td>Cell</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

beforeEach(() => {
  resizeObservers.length = 0;
  globalThis.ResizeObserver =
    RecordingResizeObserver as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  globalThis.ResizeObserver = originalResizeObserver;
});

describe("commentable block layout", () => {
  it.each([false, true])(
    "measures table rows separately from their threads with diff %s",
    (diff) => {
      const preview = document.createElement("div");
      const table = `<div class="commentable-table"><table>
      <thead><tr class="commentable-block commentable-content" data-source-line="1"><th>Header</th></tr></thead>
      <tbody>
        <tr class="commentable-block commentable-content" data-source-line="3"><td>First</td></tr>
        <tr><td><div class="comment-thread">Thread</div></td></tr>
        <tr class="commentable-block commentable-content" data-source-line="4"><td>Second</td></tr>
      </tbody></table></div>`;
      preview.innerHTML = diff
        ? `<div class="document-diff-addition">${table}</div>`
        : table;
      preview.getBoundingClientRect = () => mockRect(100, 500);
      preview.querySelector('[data-source-line="3"]')!.getBoundingClientRect =
        () => mockRect(140, 180);
      preview.querySelector(".comment-thread")!.getBoundingClientRect = () =>
        mockRect(180, 300);
      expect(
        getCommentableRanges(preview).map((block) => block.startLine),
      ).toEqual([1, 3, 4]);
      expect(
        measureRangeHighlightLayouts(preview, [
          { startLine: 3, endLine: 3, kind: "selection" },
        ]),
      ).toEqual([
        { startLine: 3, endLine: 3, kind: "selection", top: 40, bottom: 80 },
      ]);
    },
  );

  it.each([false, true])(
    "keeps an intervening comment thread outside the range highlight (table: %s)",
    (table) => {
      const preview = document.createElement("div");
      preview.innerHTML = table
        ? `<div class="commentable-table"><table><tbody>
            <tr class="commentable-block commentable-content" data-source-line="1"><td>First</td></tr>
            <tr class="commentable-block commentable-content" data-source-line="2"><td>Middle</td></tr>
            <tr><td><div class="comment-thread">Comment on line 2</div></td></tr>
            <tr class="commentable-block commentable-content" data-source-line="3"><td>Last</td></tr>
          </tbody></table></div>`
        : `<div class="commentable-block" data-source-line="1"><div class="commentable-content">First</div></div>
          <div class="commentable-block" data-source-line="2"><div class="commentable-content">Middle</div>
            <div class="comment-thread">Comment on line 2</div>
          </div>
          <div class="commentable-block" data-source-line="3"><div class="commentable-content">Last</div></div>`;
      preview.getBoundingClientRect = () => mockRect(100, 400);
      const [first, middle, last] = preview.querySelectorAll(
        ".commentable-content",
      );
      first.getBoundingClientRect = () => mockRect(110, 130);
      middle.getBoundingClientRect = () => mockRect(140, 160);
      last.getBoundingClientRect = () => mockRect(260, 280);
      const thread = preview.querySelector(".comment-thread")!;
      thread.getBoundingClientRect = () => mockRect(180, 240);
      const threadRow = thread.closest("tr");
      if (threadRow) threadRow.getBoundingClientRect = () => mockRect(160, 250);

      const range = { startLine: 1, endLine: 3, kind: "comment" as const };
      expect(measureRangeHighlightLayouts(preview, [range])).toEqual([
        { ...range, top: 10, bottom: 60 },
        { ...range, top: 160, bottom: 180 },
      ]);
      const lastLine = { startLine: 3, endLine: 3, kind: "comment" as const };
      expect(measureRangeHighlightLayouts(preview, [lastLine])).toEqual([
        { ...lastLine, top: 160, bottom: 180 },
      ]);
    },
  );

  it("keeps a nested comment thread outside the enclosing content highlight", () => {
    const preview = document.createElement("div");
    preview.innerHTML = `<div class="commentable-block" data-source-line="1" data-source-end-line="3">
      <div class="commentable-content"><blockquote>
        First <div class="comment-thread">Nested comment</div> Last
      </blockquote></div>
    </div>`;
    preview.getBoundingClientRect = () => mockRect(100, 400);
    preview.querySelector(".commentable-content")!.getBoundingClientRect = () =>
      mockRect(110, 280);
    preview.querySelector(".comment-thread")!.getBoundingClientRect = () =>
      mockRect(160, 250);

    const range = { startLine: 1, endLine: 3, kind: "selection" as const };
    expect(measureRangeHighlightLayouts(preview, [range])).toEqual([
      { ...range, top: 10, bottom: 60 },
      { ...range, top: 150, bottom: 180 },
    ]);
  });

  it.each(["hover", "comment", "selection"] as const)(
    "uses the full padded content bounds for %s, including indented diff blocks",
    (kind) => {
      const preview = document.createElement("div");
      preview.setAttribute("data-document-diff", "");
      preview.innerHTML = `
        <div class="document-diff-addition">
          <div class="commentable-block" data-source-line="3" data-source-end-line="5">
            <div class="commentable-content" style="padding: 12px">Content</div>
          </div>
        </div>`;
      preview.getBoundingClientRect = () => new DOMRect(40, 100, 800, 400);
      preview.querySelector(".commentable-content")!.getBoundingClientRect =
        () => new DOMRect(55, 120, 785, 64);
      expect(
        measureRangeHighlightLayouts(preview, [
          { startLine: 3, endLine: 5, kind },
        ]),
      ).toEqual([{ startLine: 3, endLine: 5, kind, top: 20, bottom: 84 }]);
      const overlapping = ["hover", "comment", "selection"]
        .slice(0, ["hover", "comment", "selection"].indexOf(kind) + 1)
        .map((state) => ({
          startLine: 4,
          endLine: 4,
          kind: state as RangeHighlight["kind"],
        }));
      expect(measureRangeHighlightLayouts(preview, overlapping)).toEqual([
        { startLine: 4, endLine: 4, kind, top: 20, bottom: 84 },
      ]);
      if (kind === "comment") {
        expect(
          measureRangeHighlightLayouts(preview, [
            { startLine: 2, endLine: 2, kind },
          ]),
        ).toEqual([{ startLine: 2, endLine: 2, kind, top: 20, bottom: 84 }]);
      }
    },
  );

  it("collects direct and list-nested commentable source lines", () => {
    const preview = document.createElement("div");
    preview.innerHTML = `
      <div class="commentable-block" data-source-line="7"></div>
      <ul class="comment-markdown-list">
        <li><div class="commentable-block" data-source-line="3"></div></li>
      </ul>
      <section><div class="commentable-block" data-source-line="1"></div></section>
    `;

    expect(
      getCommentableRanges(preview).map((block) => block.startLine),
    ).toEqual([3, 7]);
  });

  it.each(["comment", "selection"] as const)(
    "joins adjacent %s blocks across diff boundaries",
    (kind) => {
      const preview = document.createElement("div");
      preview.setAttribute("data-document-diff", "");
      preview.innerHTML = `
      <div class="commentable-block" data-source-line="1"><div class="commentable-content"></div></div>
      <div class="document-diff-addition">
        <div class="commentable-block" data-source-line="3"><div class="commentable-content"></div></div>
      </div>
      <div class="document-diff-addition">
        <ul class="comment-markdown-list">
          <li><div class="commentable-block" data-source-line="5"><div class="commentable-content"></div></div></li>
        </ul>
      </div>
      <div class="commentable-block" data-source-line="7"><div class="commentable-content"></div></div>
    `;
      preview.getBoundingClientRect = () => mockRect(100, 400);
      const contents = preview.querySelectorAll<HTMLElement>(
        ".commentable-content",
      );
      contents.forEach((content, index) => {
        content.getBoundingClientRect = () =>
          mockRect(110 + index * 50, 140 + index * 50);
      });

      expect(
        measureRangeHighlightLayouts(preview, [
          { startLine: 1, endLine: 7, kind },
        ]),
      ).toEqual([{ startLine: 1, endLine: 7, kind, top: 10, bottom: 190 }]);
      expect(
        measureRangeHighlightLayouts(preview, [
          { startLine: 1, endLine: 3, kind },
          { startLine: 5, endLine: 7, kind },
        ]),
      ).toEqual([
        { startLine: 1, endLine: 3, kind, top: 10, bottom: 90 },
        { startLine: 5, endLine: 7, kind, top: 110, bottom: 190 },
      ]);
    },
  );

  it.each(["comment", "selection"] as const)(
    "splits %s outlines at removed content in diff mode",
    (kind) => {
      const preview = document.createElement("div");
      preview.setAttribute("data-document-diff", "");
      preview.innerHTML = `
      <div class="commentable-block" data-source-line="1"><div class="commentable-content"></div></div>
      <div class="document-diff-deletion">Removed content</div>
      <div class="document-diff-addition">
        <div class="commentable-block" data-source-line="3"><div class="commentable-content"></div></div>
      </div>
    `;
      preview.getBoundingClientRect = () => mockRect(100, 400);
      const contents = preview.querySelectorAll<HTMLElement>(
        ".commentable-content",
      );
      contents[0].getBoundingClientRect = () => mockRect(110, 140);
      contents[1].getBoundingClientRect = () => mockRect(300, 340);
      expect(
        getCommentableRanges(preview).map((block) => block.startLine),
      ).toEqual([1, 3]);
      expect(
        measureRangeHighlightLayouts(preview, [
          { startLine: 1, endLine: 3, kind },
        ]),
      ).toEqual([
        { startLine: 1, endLine: 3, kind, top: 10, bottom: 40 },
        { startLine: 1, endLine: 3, kind, top: 200, bottom: 240 },
      ]);
    },
  );

  it("measures range highlights again when the preview is resized", async () => {
    const ranges: RangeHighlight[] = [
      {
        startLine: 1,
        endLine: 4,
        kind: "selection",
      },
    ];
    const { unmount } = render(<LayoutHarness ranges={ranges} />);
    const preview = screen.getByTestId("preview");
    const first = screen.getByTestId("first");
    const second = screen.getByTestId("second");
    expect(preview.dataset.lines).toBe("1,4,5");
    expect(resizeObservers).toHaveLength(1);
    expect(resizeObservers[0].observe).toHaveBeenCalledWith(preview);

    preview.getBoundingClientRect = () => mockRect(100, 400);
    first.getBoundingClientRect = () => mockRect(120, 150);
    second.getBoundingClientRect = () => mockRect(210, 250);
    act(() => {
      resizeObservers[0].callback(
        [],
        resizeObservers[0] as unknown as ResizeObserver,
      );
    });

    await waitFor(() =>
      expect(JSON.parse(preview.dataset.layouts ?? "[]")).toEqual([
        {
          startLine: 1,
          endLine: 4,
          kind: "selection",
          top: 20,
          bottom: 150,
        },
      ]),
    );

    unmount();
    expect(resizeObservers[0].disconnect).toHaveBeenCalledOnce();
  });

  it("updates the highlight when a nested thread resizes within fixed content bounds", () => {
    const range = { startLine: 1, endLine: 2, kind: "selection" as const };
    render(<LayoutHarness ranges={[range]} />);
    const preview = screen.getByTestId("preview");
    const thread = screen.getByTestId("nested-thread");
    preview.getBoundingClientRect = () => mockRect(100, 400);
    screen.getByTestId("first").getBoundingClientRect = () =>
      mockRect(110, 210);
    const observer = resizeObservers[0];
    expect(observer.observe).toHaveBeenCalledWith(thread);

    const resizeThread = (bottom: number) => {
      thread.getBoundingClientRect = () => mockRect(140, bottom);
      act(() => observer.callback([], observer as unknown as ResizeObserver));
      return JSON.parse(preview.dataset.layouts ?? "[]");
    };
    expect(resizeThread(160)).toEqual([
      { ...range, top: 10, bottom: 40 },
      { ...range, top: 60, bottom: 110 },
    ]);
    expect(resizeThread(180)).toEqual([
      { ...range, top: 10, bottom: 40 },
      { ...range, top: 80, bottom: 110 },
    ]);
  });

  it("extends only the table's highlight when the table grows past the text", () => {
    render(
      <LayoutHarness
        ranges={[{ startLine: 4, endLine: 5, kind: "selection" }]}
      />,
    );
    const preview = screen.getByTestId("preview");
    const table = screen.getByTestId("table");
    preview.getBoundingClientRect = () => new DOMRect(200, 100, 800, 400);
    screen.getByTestId("second").getBoundingClientRect = () =>
      new DOMRect(200, 120, 800, 30);
    screen.getByTestId("row").getBoundingClientRect = () =>
      new DOMRect(80, 160, 1200, 40);
    table.getBoundingClientRect = () => new DOMRect(80, 155, 1040, 50);

    expect(resizeObservers[0].observe).toHaveBeenCalledWith(table);
    act(() => {
      resizeObservers[0].callback(
        [],
        resizeObservers[0] as unknown as ResizeObserver,
      );
    });

    expect(JSON.parse(preview.dataset.layouts ?? "[]")).toEqual([
      { startLine: 4, endLine: 5, kind: "selection", top: 20, bottom: 50 },
      {
        startLine: 4,
        endLine: 5,
        kind: "selection",
        top: 60,
        bottom: 100,
        outsetLeft: 120,
        outsetRight: 120,
      },
    ]);
  });
});

it("reuses comment geometry across hover changes and preserves comment priority", () => {
  const ranges: RangeHighlight[] = [
    { startLine: 1, endLine: 2, kind: "comment" },
  ];
  const { rerender } = render(<LayoutHarness ranges={ranges} />);
  const measure = vi.spyOn(
    screen.getByTestId("first"),
    "getBoundingClientRect",
  );
  rerender(
    <LayoutHarness ranges={ranges} hover={{ startLine: 4, endLine: 4 }} />,
  );
  const kinds = () =>
    JSON.parse(screen.getByTestId("preview").dataset.layouts!).map(
      (layout: RangeHighlight) => layout.kind,
    );
  expect(kinds()).toEqual(["comment", "hover"]);
  rerender(
    <LayoutHarness ranges={ranges} hover={{ startLine: 1, endLine: 2 }} />,
  );
  expect(kinds()).toEqual(["comment"]);
  expect(measure).not.toHaveBeenCalled();
});

it("tracks a replacement table even when the preview size is unchanged", async () => {
  const ranges: RangeHighlight[] = [
    { startLine: 5, endLine: 5, kind: "comment" },
  ];
  render(
    <LayoutHarness ranges={ranges} hover={{ startLine: 5, endLine: 5 }} />,
  );
  const table = screen.getByTestId("table");
  const replacement = document.createElement("div");
  replacement.className = table.className;
  replacement.innerHTML = table.innerHTML;
  replacement.querySelector("tr")!.getBoundingClientRect = () =>
    mockRect(70, 99);
  act(() => table.replaceWith(replacement));
  await waitFor(() =>
    expect(JSON.parse(screen.getByTestId("preview").dataset.layouts!)).toEqual([
      { startLine: 5, endLine: 5, kind: "comment", top: 70, bottom: 99 },
    ]),
  );
  expect(resizeObservers[0].observe).toHaveBeenCalledWith(replacement);
  expect(resizeObservers[0].unobserve).toHaveBeenCalledWith(table);
});
