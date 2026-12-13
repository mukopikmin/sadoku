import { afterEach, expect, it, vi } from "vitest";
import { useCommentMarginLayout } from "../pages/markdown/useCommentMarginLayout";
import { createComment } from "./commentFixtures";
import { cleanup, renderHook } from "./domTestUtils";

afterEach(cleanup);

it("keeps other markers clear of an expanded card and restores their anchor positions when it collapses", () => {
  const preview = document.createElement("div");
  const margin = document.createElement("div");
  const comments = new Map(
    [1, 3, 5].map((line) => {
      const comment = createComment({
        id: line,
        startLine: line,
        endLine: line,
      });
      if (comment.state !== "active")
        throw new Error("Expected an active comment");
      return [line, [comment]];
    }),
  );
  for (const [line, top] of [
    [1, 20],
    [3, 60],
    [5, 250],
  ]) {
    const block = document.createElement("div");
    block.className = "commentable-block";
    block.dataset.sourceLine = String(line);
    vi.spyOn(block, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, top, 500, 20),
    );
    preview.append(block);

    const card = document.createElement("div");
    card.dataset.marginCard = `current-${line}`;
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 250, 120),
    );
    margin.append(card);

    const marker = document.createElement("button");
    marker.dataset.marker = `current-${line}`;
    vi.spyOn(marker, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 32, 32),
    );
    margin.append(marker);
  }
  const card = margin.querySelector('[data-margin-card="current-1"]')!;
  card.setAttribute("data-expanded", "true");
  const { result, rerender } = renderHook(() =>
    useCommentMarginLayout(
      { current: preview },
      { current: margin },
      comments,
      new Map(),
    ),
  );
  expect(result.current.map(({ markerTop }) => markerTop)).toEqual([
    20, 142, 250,
  ]);
  card.removeAttribute("data-expanded");
  rerender();
  expect(result.current.map(({ markerTop }) => markerTop)).toEqual([
    20, 60, 250,
  ]);
});
