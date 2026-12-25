import type { ActiveComment } from "../../models/comment";

export type CommentRange = { endLine: number; startLine: number };

export type RangeHighlight = CommentRange & {
  kind: "comment" | "selection" | "hover";
};

export type CommentRangeSelection = {
  actionLine: number;
  anchor: CommentRange;
  range: CommentRange;
};

export const isLineInRange = (line: number, range: CommentRange): boolean =>
  line >= range.startLine && line <= range.endLine;

// Blocks are sorted by source position. Use their full extent so a line near
// the end of a paragraph cannot jump to the next block. For nested blocks,
// prefer the exact target, otherwise the last overlapping block.
export const getCommentAnchorLine = (
  comment: CommentRange,
  blocks: readonly CommentRange[],
): number => {
  let anchor = comment.endLine;
  let distance = Infinity;
  for (const block of blocks) {
    if (
      block.startLine === comment.startLine &&
      block.endLine === comment.endLine
    )
      return block.startLine;
    const gap = Math.max(
      0,
      comment.startLine - block.endLine,
      block.startLine - comment.endLine,
    );
    if (gap === 0 || gap < distance) {
      anchor = block.startLine;
      distance = gap;
    }
  }
  return anchor;
};

export const groupCommentsByAnchorLine = (
  comments: readonly ActiveComment[],
  blocks: readonly CommentRange[],
): Map<number, ActiveComment[]> => {
  const grouped = new Map<number, ActiveComment[]>();
  for (const comment of comments) {
    const anchorLine = getCommentAnchorLine(comment, blocks);
    grouped.set(anchorLine, [...(grouped.get(anchorLine) ?? []), comment]);
  }
  return grouped;
};

export const mergeCommentRanges = (
  ranges: readonly CommentRange[],
): CommentRange[] => {
  const sorted = [...ranges].sort(
    (left, right) =>
      left.startLine - right.startLine || left.endLine - right.endLine,
  );
  const merged: CommentRange[] = [];
  for (const range of sorted) {
    const previous = merged.at(-1);
    if (!previous || range.startLine > previous.endLine + 1) {
      merged.push({ ...range });
      continue;
    }
    previous.endLine = Math.max(previous.endLine, range.endLine);
  }
  return merged;
};

export const subtractCommentRange = (
  ranges: readonly CommentRange[],
  excluded?: CommentRange,
): CommentRange[] => {
  if (!excluded) return ranges.map((range) => ({ ...range }));

  return ranges.flatMap((range) => {
    if (
      excluded.endLine < range.startLine ||
      excluded.startLine > range.endLine
    )
      return [{ ...range }];

    const remaining: CommentRange[] = [];
    if (excluded.startLine > range.startLine) {
      remaining.push({
        startLine: range.startLine,
        endLine: excluded.startLine - 1,
      });
    }
    if (excluded.endLine < range.endLine) {
      remaining.push({
        startLine: excluded.endLine + 1,
        endLine: range.endLine,
      });
    }
    return remaining;
  });
};

export const deriveRangeHighlights = (
  comments: readonly CommentRange[],
  selectedRange?: CommentRange,
): RangeHighlight[] => {
  const commentRanges = mergeCommentRanges(comments);

  return [
    ...subtractCommentRange(commentRanges, selectedRange).map((range) => ({
      ...range,
      kind: "comment" as const,
    })),
    ...(selectedRange
      ? [{ ...selectedRange, kind: "selection" as const }]
      : []),
  ];
};

export const resolveCommentRangeSelection = (
  currentRange: CommentRange | undefined,
  clickedRange: CommentRange,
  anchor: CommentRange | undefined,
  extend: boolean,
): CommentRangeSelection | undefined => {
  if (
    currentRange?.startLine === clickedRange.startLine &&
    currentRange.endLine === clickedRange.endLine
  )
    return undefined;

  if (!extend || anchor === undefined) {
    return {
      actionLine: clickedRange.startLine,
      anchor: clickedRange,
      range: { ...clickedRange },
    };
  }

  return {
    actionLine:
      clickedRange.endLine >= anchor.endLine
        ? clickedRange.startLine
        : anchor.startLine,
    anchor,
    range: {
      endLine: Math.max(anchor.endLine, clickedRange.endLine),
      startLine: Math.min(anchor.startLine, clickedRange.startLine),
    },
  };
};
