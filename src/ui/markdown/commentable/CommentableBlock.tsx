import {
  Box,
  Flex,
  IconButton,
  Popover,
  Portal,
  Stack,
  useBreakpointValue,
} from "@chakra-ui/react";
import { CodeXml, Link, Plus, RotateCcw } from "lucide-react";
import { useContext, useMemo } from "react";
import { TableResizeControllerContext } from "../tableResizeControllerContext";
import type React from "react";
import type { ActiveComment } from "../../models/comment";
import { CommentItem } from "../../components/comments/CommentItem";
import { NewCommentForm } from "./NewCommentForm";
import { Tooltip } from "../../components/ui/tooltip";
import {
  MarkdownListDepthContext,
  markdownListIndentEm,
  markdownTopLevelListIndentEm,
} from "../markdownRenderers";
import type { CommentRange } from "./commentRanges";
import {
  type CommentControlProps,
  getTextSelectionWithin,
  formatRangeLabel,
  SourceLineContext,
  QuoteContext,
} from "./commentRendering";

export type CommentableBlockLayout = {
  blockProps: React.HTMLAttributes<HTMLElement> & {
    "data-source-line": number;
    "data-source-end-line": number;
  };
  content: (children: React.ReactNode) => React.ReactNode;
  anchor: (element: React.ReactElement) => React.ReactNode;
  thread: React.ReactNode;
  contentProps: Pick<
    React.HTMLAttributes<HTMLElement>,
    "onClick" | "onMouseDown"
  >;
};

type CommentableBlockProps = CommentControlProps & {
  children: React.ReactNode;
  inlineComments?: boolean;
  inlineThreadComments?: ActiveComment[];
  className?: string;
  hasRangeHighlight: boolean;
  headingId?: string;
  isAdding: boolean;
  isRangeActionLine: boolean;
  isSelected: boolean;
  sourceRange: CommentRange;
  renderLayout?: (layout: CommentableBlockLayout) => React.ReactNode;
};

const isCommentRangeTarget = (target: EventTarget): target is Element =>
  target instanceof Element &&
  !target.closest(
    "button, input, label, select, textarea, a:not(.heading-anchor)",
  );

export const CommentableBlock = ({
  actions,
  activeRange,
  children,
  inlineComments,
  inlineThreadComments,
  className,
  hasRangeHighlight,
  headingId,
  isAdding,
  isRangeActionLine,
  isSelected,
  sourceRange,
  renderLayout,
  onCloseCommentForm,
  onOpenCommentForm,
  onOpenRawMarkdown,
  onSelectCommentRange,
  selectedRange,
  selectionAnchorRef,
}: CommentableBlockProps) => {
  const compact = useBreakpointValue(
    { base: true, md: false },
    { fallback: "md" },
  );
  const resize = useContext(TableResizeControllerContext);
  const pendingRange = activeRange ?? selectedRange ?? sourceRange;
  const contentProps: CommentableBlockLayout["contentProps"] = {
    onMouseDown: (event: React.MouseEvent<HTMLElement>) => {
      if (
        event.shiftKey &&
        event.button === 0 &&
        isCommentRangeTarget(event.target)
      ) {
        event.preventDefault();
      }
    },
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      if (!isCommentRangeTarget(event.target)) return;
      if (event.target.closest("a.heading-anchor")) event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) {
        const preview = event.currentTarget.closest(".markdown-preview");
        if (preview) getTextSelectionWithin(preview)?.removeAllRanges();
      } else if (getTextSelectionWithin(event.currentTarget)) return;
      onSelectCommentRange(sourceRange, { extend: event.shiftKey });
    },
  };
  const ancestorSourceLines = useContext(SourceLineContext);
  const listDepth = useContext(MarkdownListDepthContext);
  const inQuote = useContext(QuoteContext);
  const inList = listDepth > 0;
  const useSelectionBounds = inList || inQuote;
  const commentIndentEm = inList
    ? markdownTopLevelListIndentEm + (listDepth - 1) * markdownListIndentEm
    : 0;
  const sourceLines = useMemo(() => {
    return new Set([...ancestorSourceLines, sourceRange.startLine]);
  }, [ancestorSourceLines, sourceRange.startLine]);

  const blockProps: CommentableBlockLayout["blockProps"] = {
    className: [
      "commentable-block",
      isSelected ? "commentable-block-selected" : undefined,
      isSelected ? "commentable-block-range-selected" : undefined,
      hasRangeHighlight ? "commentable-block-highlighted" : undefined,
      className,
    ]
      .filter(Boolean)
      .join(" "),
    "data-source-end-line": sourceRange.endLine,
    "data-source-line": sourceRange.startLine,
    style: {
      "--comment-indent-offset": `${commentIndentEm}em`,
    } as React.CSSProperties,
  };
  const content = (children: React.ReactNode) => (
    <SourceLineContext.Provider value={sourceLines}>
      {children}
    </SourceLineContext.Provider>
  );
  const gutter = isRangeActionLine && !isAdding && (
    <Flex
      className="comment-line-gutter"
      align="start"
      direction={compact ? "row" : "column"}
      wrap="wrap"
      gap="1"
      mb="0"
    >
      <Tooltip content={`Add comment on ${formatRangeLabel(pendingRange)}`}>
        <IconButton
          aria-label={`Add comment on ${formatRangeLabel(pendingRange)}`}
          bg="canvas"
          borderColor="accent"
          className="comment-line-button"
          color="accent"
          onClick={onOpenCommentForm}
          size="xs"
          type="button"
          variant="outline"
          _focusVisible={{ borderColor: "accent", color: "accent" }}
          _hover={{ borderColor: "accent", color: "accent" }}
        >
          <Plus aria-hidden="true" />
        </IconButton>
      </Tooltip>
      {resize && (
        <Tooltip content="Reset column widths">
          <IconButton
            aria-label="Reset column widths"
            size="xs"
            variant="outline"
            bg="canvas"
            borderColor="border"
            color="fg.muted"
            disabled={!resize.widths.some((width) => width > 0)}
            onClick={resize.reset}
            type="button"
          >
            <RotateCcw aria-hidden="true" />
          </IconButton>
        </Tooltip>
      )}
      {headingId && isSelected && (
        <Tooltip content="Update URL with heading link">
          <IconButton
            aria-label="Update URL with heading link"
            bg="canvas"
            borderColor="border"
            color="fg.muted"
            onClick={() => {
              globalThis.location.hash = headingId;
            }}
            size="xs"
            type="button"
            variant="outline"
          >
            <Link aria-hidden="true" />
          </IconButton>
        </Tooltip>
      )}
      <Tooltip
        content={`View raw Markdown for ${formatRangeLabel(pendingRange)}`}
      >
        <IconButton
          aria-label={`View raw Markdown for ${formatRangeLabel(pendingRange)}`}
          bg="canvas"
          borderColor="border"
          color="fg.muted"
          onClick={() => onOpenRawMarkdown(pendingRange)}
          size="xs"
          type="button"
          variant="outline"
        >
          <CodeXml aria-hidden="true" />
        </IconButton>
      </Tooltip>
    </Flex>
  );
  const anchor = (element: React.ReactElement) => (
    <Popover.Anchor asChild>{element}</Popover.Anchor>
  );
  const blockContent = (
    <Box className="commentable-content" {...contentProps}>
      {useSelectionBounds && gutter && (
        <Popover.Anchor
          as="span"
          aria-hidden="true"
          className="comment-selection-fallback-anchor"
        />
      )}
      <Box className="comment-markdown-body">{content(children)}</Box>
    </Box>
  );
  const showComposer = inlineComments && isAdding && activeRange;
  const thread = (showComposer || Boolean(inlineThreadComments?.length)) && (
    <Stack className="comment-thread" gap="3">
      {inlineThreadComments?.map((comment) => (
        <CommentItem
          actions={actions}
          key={comment.id}
          comment={comment}
          lineLabel={formatRangeLabel(comment).replace("line", "Line")}
        />
      ))}
      {showComposer && (
        <NewCommentForm
          key={activeRange.startLine}
          range={activeRange}
          anchorLine={sourceRange.startLine}
        />
      )}
    </Stack>
  );
  const layout = renderLayout ? (
    renderLayout({
      blockProps,
      content,
      anchor,
      contentProps,
      thread,
    })
  ) : (
    <Box {...blockProps}>
      {useSelectionBounds ? blockContent : anchor(blockContent)}
      {thread}
    </Box>
  );
  return (
    <Popover.Root
      open={Boolean(gutter)}
      autoFocus={false}
      closeOnInteractOutside={false}
      onOpenChange={({ open }) => {
        if (!open) onCloseCommentForm();
      }}
      positioning={{
        getAnchorElement: useSelectionBounds
          ? () => selectionAnchorRef?.current ?? null
          : undefined,
        placement: compact ? "top-start" : "left-start",
        strategy: "fixed",
        flip: compact ? true : ["top-start", "bottom-start"],
        slide: true,
        // Keep actions reachable even when a block anchored to its own content is taller than the viewport.
        overlap: !useSelectionBounds,
        hideWhenDetached: true,
      }}
    >
      {layout}
      {gutter && (
        <Portal>
          <Popover.Positioner>
            <Popover.Content
              aria-label="Comment actions"
              width="auto"
              p={compact ? "2" : "0"}
            >
              {gutter}
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      )}
    </Popover.Root>
  );
};
