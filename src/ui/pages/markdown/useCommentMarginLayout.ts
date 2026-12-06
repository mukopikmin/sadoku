import { useLayoutEffect, useState, type RefObject } from "react";
import type { ActiveComment, StaleComment } from "../../models/comment";
import { commentableBlockSelector } from "../../markdown/commentable/useCommentableBlockLayout";

type Location = {
  key: string;
  anchor: HTMLElement;
  line: number;
  removed: boolean;
  composing: boolean;
  markerTop: number;
  cardTop: number;
};

export function useCommentMarginLayout(
  previewRef: RefObject<HTMLElement | null>,
  marginRef: RefObject<HTMLElement | null>,
  active: ReadonlyMap<number, ActiveComment[]>,
  deleted: ReadonlyMap<number, StaleComment[]>,
  composeLine?: number,
) {
  const [locations, setLocations] = useState<Location[]>([]);
  const hasThreads =
    active.size > 0 || deleted.size > 0 || composeLine !== undefined;
  // Markdown, cards and their sizes can change independently (images, replies, editing).
  useLayoutEffect(() => {
    const preview = previewRef.current;
    const margin = marginRef.current;
    if (!preview || !margin || !hasThreads) return;
    const measure = () => {
      const blocks = preview.querySelectorAll<HTMLElement>(
        `${commentableBlockSelector}, :scope > .document-diff-deletion`,
      );
      const origin = margin.getBoundingClientRect().top;
      let cardBottom = 0;
      const positioned: (Location & { markerHeight: number })[] = [];
      let expandedCard:
        | { key: string; top: number; bottom: number }
        | undefined;
      for (const block of blocks) {
        const removed = block.hasAttribute("data-previous-source-line");
        const line = Number(
          removed ? block.dataset.previousSourceLine : block.dataset.sourceLine,
        );
        const comments = (removed ? deleted : active).get(line);
        const composing = !removed && line === composeLine;
        if (!comments?.length && !composing) continue;
        const key = `${removed ? "previous" : "current"}-${line}`;
        const content =
          block.querySelector<HTMLElement>(":scope > .commentable-content") ??
          block;
        const anchorTop = Math.max(
          0,
          content.getBoundingClientRect().top - origin,
        );
        const cardTop = Math.max(anchorTop, cardBottom);
        const card = margin.querySelector(`[data-margin-card="${key}"]`);
        const marker = margin.querySelector(`[data-marker="${key}"]`);
        const height = card?.getBoundingClientRect().height ?? 0;
        if (card?.hasAttribute("data-expanded")) {
          expandedCard = { key, top: cardTop, bottom: cardTop + height };
        }
        cardBottom = cardTop + height + 12;
        positioned.push({
          key,
          anchor: content,
          line,
          removed,
          markerTop: anchorTop,
          markerHeight: marker?.getBoundingClientRect().height ?? 0,
          cardTop,
          composing,
        });
      }
      // An expanded card occupies the lane usually reserved for the markers.
      let markerBottom = 0;
      const next = positioned.map(({ markerHeight, ...location }) => {
        if (!markerHeight || location.key === expandedCard?.key)
          return location;
        let markerTop = Math.max(location.markerTop, markerBottom);
        if (
          expandedCard &&
          markerTop < expandedCard.bottom + 2 &&
          markerTop + markerHeight + 2 > expandedCard.top
        ) {
          markerTop = expandedCard.bottom + 2;
        }
        markerBottom = markerTop + markerHeight + 2;
        return { ...location, markerTop };
      });
      setLocations((current) =>
        current.length === next.length &&
        current.every(
          (v, i) =>
            v.key === next[i].key &&
            v.anchor === next[i].anchor &&
            v.composing === next[i].composing &&
            v.markerTop === next[i].markerTop &&
            v.cardTop === next[i].cardTop,
        )
          ? current
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    for (const element of [
      ...preview.children,
      ...margin.querySelectorAll("[data-margin-card], [data-marker]"),
    ])
      observer.observe(element);
    return () => observer.disconnect();
  });
  return hasThreads ? locations : [];
}
