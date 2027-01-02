import {
  type RefObject,
  useCallback,
  useLayoutEffect,
  useEffectEvent,
  type ReactNode,
  useState,
} from "react";

export type HighlightLayout = {
  kind: "comment" | "selection" | "hover" | "addition" | "deletion";
  top: number;
  bottom: number;
  outsetLeft?: number;
  outsetRight?: number;
  startLine?: number;
  endLine?: number;
};

export const measureHighlightGroups = <Range>(
  preview: HTMLElement,
  groups: readonly {
    range: Range;
    elements: readonly HTMLElement[];
    table?: HTMLElement;
  }[],
  excludedElements: Iterable<Element> = [],
): (Range &
  Pick<HighlightLayout, "top" | "bottom" | "outsetLeft" | "outsetRight">)[] => {
  const previewRect = preview.getBoundingClientRect();
  // Dialog entrance scaling changes viewport coordinates, not overlay layout.
  const scale =
    preview.offsetWidth > 0 && previewRect.width > 0
      ? previewRect.width / preview.offsetWidth
      : 1;
  const exclusions = [...excludedElements]
    .map((element) => element.getBoundingClientRect())
    .filter(({ top, bottom }) => top < bottom)
    .sort((left, right) => left.top - right.top);
  const bands: { top: number; bottom: number }[] = [];
  let bandTop = -Infinity;
  for (const { top, bottom } of exclusions) {
    if (top > bandTop) bands.push({ top: bandTop, bottom: top });
    bandTop = Math.max(bandTop, bottom);
  }
  bands.push({ top: bandTop, bottom: Infinity });

  return groups.flatMap(({ range, elements, table }) => {
    if (elements.length === 0) return [];
    const rects = elements
      .map((element) => element.getBoundingClientRect())
      .sort((left, right) => left.top - right.top);
    const scrollport = table?.querySelector(":scope > .markdown-table-scroll");
    const tableRect = (scrollport ?? table)?.getBoundingClientRect();
    const rowsRect = scrollport
      ?.querySelector(":scope > table")
      ?.getBoundingClientRect();
    const outsetLeft = tableRect
      ? (previewRect.left -
          Math.max(tableRect.left, rowsRect?.left ?? -Infinity)) /
        scale
      : 0;
    const outsetRight = tableRect
      ? (Math.min(tableRect.right, rowsRect?.right ?? Infinity) -
          previewRect.right) /
        scale
      : 0;
    // Bound each segment by its own content so gaps around excluded areas stay clear.
    const segments: { top: number; bottom: number }[] = [];
    // A group near the end of the preview can skip all earlier bands.
    let firstBand = 0;
    let end = bands.length - 1;
    while (firstBand < end) {
      const middle = Math.floor((firstBand + end) / 2);
      if (bands[middle].bottom <= rects[0].top) firstBand = middle + 1;
      else end = middle;
    }
    for (const rect of rects) {
      while (bands[firstBand].bottom <= rect.top) firstBand++;
      for (let index = firstBand; index < bands.length; index++) {
        const band = bands[index];
        if (band.top >= rect.bottom) break;
        const bottom = Math.min(band.bottom, rect.bottom);
        const segment = segments[index];
        if (segment) {
          segment.bottom = Math.max(segment.bottom, bottom);
        } else {
          segments[index] = { top: Math.max(band.top, rect.top), bottom };
        }
      }
    }
    return segments.map(({ top, bottom }) => ({
      ...range,
      ...(outsetLeft > 0 && { outsetLeft }),
      ...(outsetRight > 0 && { outsetRight }),
      top: (top - previewRect.top) / scale,
      bottom: (bottom - previewRect.top) / scale,
    }));
  });
};

export const useHighlightLayouts = <Layout extends HighlightLayout>(
  previewRef: RefObject<HTMLElement | null>,
  measure: (preview: HTMLElement, layoutChanged: boolean) => Layout[],
  resizeTargetSelector?: string,
  content?: ReactNode,
) => {
  const [layouts, setLayouts] = useState<Layout[]>([]);
  const updateLayouts = useCallback(
    (layoutChanged: boolean) => {
      const preview = previewRef.current;
      if (!preview) return;
      const next = measure(preview, layoutChanged);
      setLayouts((current) =>
        current.length === next.length &&
        current.every(
          (layout, index) =>
            layout.top === next[index].top &&
            layout.bottom === next[index].bottom &&
            layout.outsetLeft === next[index].outsetLeft &&
            layout.outsetRight === next[index].outsetRight &&
            layout.kind === next[index].kind &&
            layout.startLine === next[index].startLine &&
            layout.endLine === next[index].endLine,
        )
          ? current
          : next,
      );
    },
    [previewRef, measure],
  );

  const remeasure = useEffectEvent(() => updateLayouts(true));
  useLayoutEffect(() => {
    updateLayouts(false);
  });

  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const view = preview.ownerDocument.defaultView ?? globalThis;
    view.addEventListener("resize", remeasure);
    const remeasureTable = ({ target }: Event) => {
      if (
        target instanceof Element &&
        target.matches(".markdown-table-scroll")
      ) {
        remeasure();
      }
    };
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(remeasure);
    observer?.observe(preview);
    let contentObserver: MutationObserver | undefined;
    if (resizeTargetSelector) {
      preview.addEventListener("scroll", remeasureTable, true);
      let targets = new Set<Element>();
      const syncTargets = () => {
        if (!observer) return;
        const next = new Set(preview.querySelectorAll(resizeTargetSelector));
        for (const target of targets)
          if (!next.has(target)) observer.unobserve(target);
        for (const target of next)
          if (!targets.has(target)) observer.observe(target);
        targets = next;
      };
      syncTargets();
      // Descendants can replace table rows without resizing the preview or
      // changing its React children. Ignore writes made by the overlay itself.
      contentObserver = new MutationObserver((records) => {
        if (
          records.every(({ target }) =>
            (target instanceof Element
              ? target
              : target.parentElement
            )?.closest(".markdown-range-highlights"),
          )
        )
          return;
        syncTargets();
        remeasure();
      });
      contentObserver.observe(preview, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
    return () => {
      view.removeEventListener("resize", remeasure);
      preview.removeEventListener("scroll", remeasureTable, true);
      contentObserver?.disconnect();
      observer?.disconnect();
    };
  }, [previewRef, resizeTargetSelector, content]);

  return layouts;
};
