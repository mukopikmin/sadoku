import { useLayoutEffect, type RefObject } from "react";

const tableSelector = [
  ":scope > .markdown-table",
  ":scope > .document-diff-addition > .markdown-table",
  ":scope > .document-diff-deletion .markdown-preview > .markdown-table",
].join(", ");

const commentSelector = "[data-margin-card], [data-marker]";
const limitProperty = "--table-comment-limit";

export function useTableCommentLimits(
  previewRef: RefObject<HTMLElement | null>,
  marginRef: RefObject<HTMLElement | null>,
  hasComments: boolean,
) {
  useLayoutEffect(() => {
    const preview = previewRef.current;
    const margin = marginRef.current;
    if (!preview || !margin || !hasComments) return;

    let tables: HTMLElement[] = [];
    let comments: HTMLElement[] = [];
    const measure = () => {
      if (tables.length === 0) return;
      const obstacles = comments
        .filter((comment) => comment.getAttribute("aria-hidden") !== "true")
        .map((comment) => comment.getBoundingClientRect())
        .filter(({ width, height }) => width > 0 && height > 0);
      const limits = tables.map((table) => {
        const { left, top, bottom } = table.getBoundingClientRect();
        let limit = Infinity;
        for (const obstacle of obstacles) {
          // The limit must still apply after narrowing the table clears the overlap.
          if (obstacle.top < bottom && obstacle.bottom > top) {
            limit = Math.min(limit, obstacle.left - left);
          }
        }
        return Number.isFinite(limit)
          ? `calc(${Math.floor(limit)}px - var(--chakra-spacing-2))`
          : "";
      });
      tables.forEach((table, index) => {
        const limit = limits[index];
        if (table.style.getPropertyValue(limitProperty) === limit) return;
        if (limit) table.style.setProperty(limitProperty, limit);
        else table.style.removeProperty(limitProperty);
      });
    };

    const resize = new ResizeObserver(measure);
    resize.observe(preview);
    resize.observe(margin);
    let targets = new Set<HTMLElement>();
    const syncTargets = () => {
      const nextTables = [
        ...preview.querySelectorAll<HTMLElement>(tableSelector),
      ];
      comments = [...margin.querySelectorAll<HTMLElement>(commentSelector)];
      const next = new Set([...nextTables, ...comments]);
      for (const table of tables) {
        if (!next.has(table)) table.style.removeProperty(limitProperty);
      }
      tables = nextTables;
      for (const target of targets) {
        if (!next.has(target)) resize.unobserve(target);
      }
      for (const target of next) {
        if (!targets.has(target)) resize.observe(target);
      }
      targets = next;
      measure();
    };
    syncTargets();

    // Layout data can replace a table wrapper. Comment positions can change
    // without a resize when cards or markers move to a different line.
    const mutations = new MutationObserver((records) => {
      if (records.some(({ type }) => type === "childList")) syncTargets();
      else measure();
    });
    mutations.observe(preview, { childList: true, subtree: true });
    mutations.observe(margin, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-hidden", "style"],
    });
    return () => {
      mutations.disconnect();
      resize.disconnect();
      for (const table of tables) table.style.removeProperty(limitProperty);
    };
  }, [previewRef, marginRef, hasComments]);
}
