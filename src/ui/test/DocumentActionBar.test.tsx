import { act, cleanup, fireEvent, render, screen } from "./testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentActionBar } from "../components/DocumentActionBar";
const diff = { state: { status: "unavailable" as const }, onToggle: () => {} };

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
      <DocumentActionBar diff={diff} markdown="# Introduction" />,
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
});

it("keeps a single table of contents and its open state when the bar updates", async () => {
  const bar = (count: number) => (
    <DocumentActionBar
      diff={diff}
      markdown="# Introduction"
      commentNavigation={{
        count,
        position: null,
        previous: null,
        next: null,
      }}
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
