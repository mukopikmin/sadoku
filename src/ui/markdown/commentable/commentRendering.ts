import { createContext, useContext, type RefObject } from "react";
import type { createTextEditorDrafts } from "../../hooks/useTextEditor";
import type { createCommentDrafts } from "./useCommentComposer";
import type { CommentActions } from "../../api/commentActions";
import type { ActiveComment, StaleComment } from "../../models/comment";
import type { MarkdownElementProps } from "../markdownRenderers";
import {
  isLineInRange,
  type CommentRange,
  type RangeHighlight,
} from "./commentRanges";

export type CommentRangeSelectionOptions = {
  extend: boolean;
};

type SourcePosition = {
  end?: {
    line?: number;
  };
  start?: {
    line?: number;
  };
};

export type SourceNode = {
  position?: SourcePosition;
};

export type CommentableComponentProps = MarkdownElementProps & {
  node?: SourceNode;
};

export type CommentControlProps = {
  actions: CommentActions;
  activeRange?: CommentRange;
  onCloseCommentForm: () => void;
  onOpenCommentForm: () => void;
  onOpenRawMarkdown: (range: CommentRange) => void;
  onSelectCommentRange: (
    range: CommentRange,
    options: CommentRangeSelectionOptions,
  ) => void;
  selectedRange?: CommentRange;
  selectionAnchorRef?: RefObject<HTMLElement | null>;
};

export type CommentRenderingContextValue = CommentControlProps & {
  actionLine?: number;
  drafts?: ReturnType<typeof createCommentDrafts>;
  replyDrafts?: ReturnType<typeof createTextEditorDrafts>;
  inlineComments?: boolean;
  inlineDeletedComments?: ReadonlyMap<number, StaleComment[]>;
  commentsByLine: Map<number, ActiveComment[]>;
  markdown: string;
  rangeHighlights: readonly RangeHighlight[];
};

export const QuoteContext = createContext(false);

export const SourceLineContext = createContext<ReadonlySet<number>>(new Set());

export const CommentRenderingContext = createContext<
  CommentRenderingContextValue | undefined
>(undefined);

export const useCommentRenderingContext = (): CommentRenderingContextValue => {
  const value = useContext(CommentRenderingContext);
  if (!value) throw new Error("Missing comment rendering context.");
  return value;
};

export const getSourceLine = (props: {
  node?: SourceNode;
}): number | undefined => props.node?.position?.start?.line;

export const getSourceRange = (props: {
  node?: SourceNode;
}): CommentRange | undefined => {
  const startLine = props.node?.position?.start?.line;
  if (startLine === undefined) return undefined;
  return {
    startLine,
    endLine: props.node?.position?.end?.line ?? startLine,
  };
};

export const formatRangeLabel = (range: CommentRange): string =>
  range.startLine === range.endLine
    ? `line ${range.startLine}`
    : `lines ${range.startLine}-${range.endLine}`;

export const getTextSelectionWithin = (element: Element): Selection | null => {
  const selection = element.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed) return null;
  return element.contains(selection.anchorNode) ||
    element.contains(selection.focusNode)
    ? selection
    : null;
};

export const getCommentableBlockProps = (
  context: CommentRenderingContextValue,
  sourceRange: { endLine: number; startLine: number },
) => {
  const {
    actionLine,
    commentsByLine,
    drafts: _drafts,
    replyDrafts: _replyDrafts,
    inlineDeletedComments: _inlineDeletedComments,
    markdown: _,
    rangeHighlights,
    ...props
  } = context;
  const { endLine, startLine } = sourceRange;
  const comments = [...commentsByLine.entries()].flatMap(([line, comments]) =>
    line >= startLine && line <= endLine ? comments : [],
  );
  // Nested blocks can share an end line. Identify the action block by its start line.
  const isRangeActionLine =
    actionLine === startLine &&
    props.selectedRange !== undefined &&
    isLineInRange(props.selectedRange.endLine, sourceRange);
  return {
    ...props,
    comments,
    inlineThreadComments: props.inlineComments
      ? commentsByLine.get(startLine)
      : undefined,
    hasRangeHighlight: rangeHighlights.some(
      (range) => range.endLine >= startLine && range.startLine <= endLine,
    ),
    isAdding: isRangeActionLine && props.activeRange !== undefined,
    isRangeActionLine,
    isSelected: props.selectedRange
      ? props.selectedRange.startLine === startLine &&
        props.selectedRange.endLine === endLine
      : false,
    sourceRange,
  };
};
