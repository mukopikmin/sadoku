import { afterEach, expect, it, vi } from "vitest";
import { useTableCommentLimits } from "../pages/markdown/useTableCommentLimits";
import { cleanup, renderHook, waitFor } from "./domTestUtils";

afterEach(cleanup);

const widthLimit = (table: HTMLElement) =>
  table.style.getPropertyValue("--table-comment-limit");

it("limits only tables beside live comments and restores their width when comments move", async () => {
  const preview = document.createElement("div");
  const table = document.createElement("div");
  table.className = "markdown-table";
  const tableRect = vi
    .spyOn(table, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(200, 100, 950, 120));
  const otherTable = document.createElement("div");
  otherTable.className = "markdown-table";
  vi.spyOn(otherTable, "getBoundingClientRect").mockReturnValue(
    new DOMRect(200, 270, 950, 100),
  );
  preview.append(table, otherTable);

  const margin = document.createElement("aside");
  const marker = document.createElement("button");
  marker.dataset.marker = "current-3";
  vi.spyOn(marker, "getBoundingClientRect").mockReturnValue(
    new DOMRect(1008, 120, 32, 32),
  );
  const card = document.createElement("div");
  card.dataset.marginCard = "current-3";
  const cardRect = vi
    .spyOn(card, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(1048, 125, 300, 90));
  margin.append(marker, card);

  renderHook(() =>
    useTableCommentLimits({ current: preview }, { current: margin }, true),
  );
  expect(widthLimit(table)).toBe("calc(808px - var(--chakra-spacing-2))");
  expect(widthLimit(otherTable)).toBe("");

  tableRect.mockReturnValue(new DOMRect(200, 100, 800, 120));
  marker.setAttribute("aria-hidden", "true");
  cardRect.mockReturnValue(new DOMRect(1020, 125, 328, 90));
  await waitFor(() =>
    expect(widthLimit(table)).toBe("calc(820px - var(--chakra-spacing-2))"),
  );

  cardRect.mockReturnValue(new DOMRect(1020, 285, 328, 90));
  card.style.marginTop = "285px";
  await waitFor(() => {
    expect(widthLimit(table)).toBe("");
    expect(widthLimit(otherTable)).toBe(
      "calc(820px - var(--chakra-spacing-2))",
    );
  });
});

it("applies the comment limit to a replacement table and clears it when unmounted", async () => {
  const preview = document.createElement("div");
  const margin = document.createElement("aside");
  const card = document.createElement("div");
  card.dataset.marginCard = "current-3";
  vi.spyOn(card, "getBoundingClientRect").mockReturnValue(
    new DOMRect(1100, 125, 300, 90),
  );
  margin.append(card);

  const table = () => {
    const wrapper = document.createElement("div");
    wrapper.className = "markdown-table";
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue(
      new DOMRect(200, 100, 950, 120),
    );
    return wrapper;
  };
  const first = table();
  preview.append(first);
  const { unmount } = renderHook(() =>
    useTableCommentLimits({ current: preview }, { current: margin }, true),
  );

  const replacement = table();
  preview.replaceChildren(replacement);
  await waitFor(() =>
    expect(widthLimit(replacement)).toBe(
      "calc(900px - var(--chakra-spacing-2))",
    ),
  );
  expect(widthLimit(first)).toBe("");
  unmount();
  expect(widthLimit(replacement)).toBe("");
});
