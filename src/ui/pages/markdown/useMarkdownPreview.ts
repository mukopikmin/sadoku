import { useEffect, useMemo, useRef, useState } from "react";
import { createTextEditorDrafts } from "../../hooks/useTextEditor";
import type { MarkdownPreviewProps } from "./MarkdownPreview";
import {
  type CommentRange,
  deriveRangeHighlights,
  groupCommentsByAnchorLine,
} from "../../markdown/commentable/commentRanges";
import type { CommentRenderingContextValue } from "../../markdown/commentable/commentRendering";
import { useCommentableBlockLayout } from "../../markdown/commentable/useCommentableBlockLayout";
import { createCommentDrafts } from "../../markdown/commentable/useCommentComposer";
import { useCommentSelection } from "../../markdown/commentable/useCommentSelection";
import { useMermaidRendering } from "../../markdown/useMermaidRendering";
import { useHeadingHashNavigation } from "../../markdown/useHeadingHashNavigation";
import { extractAgentFrontMatter } from "./frontMatter";
import { groupDeletedComments } from "../../markdown/commentable/deletedComments";

export const useMarkdownPreview = ({
  linkedCommentId,
  inlineComments,
  actions,
  comments,
  documentPath,
  markdown,
  previousMarkdown,
  showHtmlComments,
  theme,
}: MarkdownPreviewProps) => {
  const activeComments = useMemo(
    () => comments.filter((comment) => comment.state === "active"),
    [comments],
  );
  const frontMatter = useMemo(
    () => extractAgentFrontMatter(markdown, documentPath),
    [documentPath, markdown],
  );
  const previousFrontMatter = useMemo(
    () =>
      previousMarkdown === undefined
        ? undefined
        : extractAgentFrontMatter(previousMarkdown, documentPath),
    [documentPath, previousMarkdown],
  );
  const frontMatterChanged =
    previousMarkdown !== undefined &&
    JSON.stringify(frontMatter?.items.map(({ key, value }) => [key, value])) !==
      JSON.stringify(
        previousFrontMatter?.items.map(({ key, value }) => [key, value]),
      );
  const renderedMarkdown = frontMatter?.bodyMarkdown ?? markdown;
  const previewRef = useRef<HTMLDivElement>(null);
  const selectionAnchorRef = useRef<HTMLDivElement>(null);
  const [raw, setRaw] = useState<
    { status: "closed" } | { status: "open"; range: CommentRange }
  >({ status: "closed" });
  const [drafts] = useState(createCommentDrafts);
  const [replyDrafts] = useState(createTextEditorDrafts);
  const selection = useCommentSelection();
  const {
    closeCommentForm,
    openCommentForm,
    selectCommentRange,
    inspectComment,
  } = selection;
  useEffect(() => {
    if (linkedCommentId !== undefined) inspectComment(linkedCommentId);
  }, [linkedCommentId, inspectComment]);
  const selectedRange =
    selection.state.status === "selected" ||
    selection.state.status === "composing"
      ? selection.state.range
      : undefined;
  const activeRange =
    selection.state.status === "composing" ? selection.state.range : undefined;
  const actionLine =
    selection.state.status === "selected" ||
    selection.state.status === "composing"
      ? selection.state.actionLine
      : undefined;
  const inspectedId =
    selection.state.status === "reviewing"
      ? selection.state.commentId
      : undefined;
  const inspectedComment = comments.find(
    (comment) => comment.id === inspectedId,
  );
  const highlightRange =
    inspectedComment?.state === "active" ? inspectedComment : selectedRange;
  const rangeHighlights = useMemo(
    () => deriveRangeHighlights(activeComments, highlightRange),
    [activeComments, highlightRange],
  );
  const { commentableLines, deletedRanges } =
    useCommentableBlockLayout(previewRef);
  const commentsByLine = useMemo(
    () => groupCommentsByAnchorLine(activeComments, commentableLines),
    [commentableLines, activeComments],
  );
  const deletedCommentsByLine = useMemo(
    () =>
      groupDeletedComments(
        comments.filter((comment) => comment.state === "stale"),
        previousMarkdown ?? "",
        deletedRanges,
      ),
    [comments, previousMarkdown, deletedRanges],
  );

  useHeadingHashNavigation(previewRef, markdown);

  useMermaidRendering(
    undefined,
    [
      activeRange,
      comments,
      markdown,
      previousMarkdown,
      selectedRange,
      showHtmlComments,
      theme,
    ],
    theme,
  );

  const commentRenderingContext = useMemo<CommentRenderingContextValue>(
    () => ({
      actions,
      actionLine,
      activeRange,
      commentsByLine,
      inlineComments,
      inlineDeletedComments: inlineComments ? deletedCommentsByLine : undefined,
      drafts,
      replyDrafts,
      markdown,
      rangeHighlights,
      onCloseCommentForm: closeCommentForm,
      onOpenCommentForm: openCommentForm,
      onOpenRawMarkdown: (range) => setRaw({ status: "open", range }),
      onSelectCommentRange: selectCommentRange,
      selectedRange,
      selectionAnchorRef,
    }),
    [
      actions,
      actionLine,
      activeRange,
      closeCommentForm,
      commentsByLine,
      deletedCommentsByLine,
      inlineComments,
      drafts,
      replyDrafts,
      markdown,
      openCommentForm,
      rangeHighlights,
      selectCommentRange,
      selectedRange,
    ],
  );

  return {
    inspectedId: inspectedComment?.id,
    inspectComment: selection.inspectComment,
    frontMatter,
    previousFrontMatter,
    frontMatterChanged,
    renderedMarkdown,
    previewRef,
    selectionAnchorRef,
    commentRenderingContext,
    deletedCommentsByLine,
    raw,
    closeRaw: () => setRaw({ status: "closed" }),
  };
};
