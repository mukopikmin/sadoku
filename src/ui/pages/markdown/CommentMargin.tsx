import {
  Box,
  Button,
  Dialog,
  Flex,
  Portal,
  Stack,
  useBreakpointValue,
} from "@chakra-ui/react";
import { MessageSquare } from "lucide-react";
import { memo, useEffect, useId, useRef, type RefObject } from "react";
import type { StaleComment, UnresolvedComment } from "../../models/comment";
import { CommentItem } from "../../components/comments/CommentItem";
import {
  formatRangeLabel,
  useCommentRenderingContext,
} from "../../markdown/commentable/commentRendering";
import { MarginCommentForm } from "../../markdown/commentable/MarginCommentForm";
import { useCommentMarginLayout } from "./useCommentMarginLayout";

export const CommentMargin = memo(function CommentMargin({
  previewRef,
  deleted,
  inspectComment,
  inspectedId,
  wideLayout,
}: {
  previewRef: RefObject<HTMLElement | null>;
  deleted: ReadonlyMap<number, StaleComment[]>;
  inspectedId?: number;
  wideLayout: boolean;
  inspectComment: (id: number) => void;
}) {
  const {
    actions,
    commentsByLine,
    activeRange,
    actionLine,
    selectedRange,
    onCloseCommentForm,
  } = useCommentRenderingContext();
  const marginRef = useRef<HTMLElement>(null);
  const prefix = useId();
  const desktop = useBreakpointValue(
    { base: false, lg: wideLayout, "2xl": true },
    { fallback: "2xl" },
  );
  const locations = useCommentMarginLayout(
    previewRef,
    marginRef,
    commentsByLine,
    deleted,
    activeRange ? actionLine : undefined,
  );
  const commentsAt = (
    line: number,
    removed: boolean,
  ): readonly UnresolvedComment[] =>
    (removed ? deleted : commentsByLine).get(line) ?? [];
  const inspectedAnchor = locations.find((location) =>
    commentsAt(location.line, location.removed).some(
      (comment) => comment.id === inspectedId,
    ),
  )?.anchor;
  useEffect(() => {
    if (!inspectedAnchor) return;
    inspectedAnchor.setAttribute("data-inspected-anchor", "");
    return () => inspectedAnchor.removeAttribute("data-inspected-anchor");
  }, [inspectedAnchor]);
  return (
    <Box
      as="aside"
      aria-label="Comments"
      ref={marginRef}
      className="comment-margin"
    >
      {locations.map(
        ({ line, key, removed, markerTop, cardTop, composing, anchor }) => {
          const comments = commentsAt(line, removed);
          const first = comments[0];
          const inspected = comments.find((c) => c.id === inspectedId);
          const hideMarker = Boolean(desktop && inspected);
          const panelId = `${prefix}-${key}`;
          const select = (comment: UnresolvedComment) => {
            inspectComment(comment.id);
            if (desktop) anchor.scrollIntoView?.({ block: "nearest" });
          };
          const open = Boolean(inspected || composing);
          const cards = (
            <Stack gap="2">
              {comments.map((comment) => (
                <Box
                  key={comment.id}
                  className="margin-comment"
                  data-selected={
                    comment.id === inspectedId ||
                    (!removed &&
                      selectedRange?.startLine === comment.startLine &&
                      selectedRange.endLine === comment.endLine) ||
                    undefined
                  }
                  onClick={(event) => {
                    if (
                      event.target instanceof Element &&
                      !event.target.closest("button, a, input, textarea") &&
                      !window.getSelection()?.toString()
                    )
                      select(comment);
                  }}
                >
                  <CommentItem
                    actions={actions}
                    comment={comment}
                    variant="margin"
                    lineLabel={
                      removed
                        ? `Previously ${formatRangeLabel(comment)}`
                        : formatRangeLabel(comment).replace("line", "Line")
                    }
                    onOpenDocument={() => {
                      if (desktop) select(comment);
                      else {
                        onCloseCommentForm();
                        anchor.scrollIntoView?.({ block: "nearest" });
                      }
                    }}
                    showState={removed}
                  />
                </Box>
              ))}
              {composing && activeRange && (
                <MarginCommentForm
                  key={activeRange.startLine}
                  anchorLine={line}
                  range={activeRange}
                />
              )}
            </Stack>
          );
          return (
            <Box key={key} display="contents">
              {first && (
                <Button
                  type="button"
                  size="xs"
                  variant={inspected ? "solid" : "subtle"}
                  colorPalette={inspected ? "orange" : "gray"}
                  className="margin-marker"
                  data-marker={key}
                  aria-controls={desktop || open ? panelId : undefined}
                  aria-label={`Show comments on ${removed ? "former " : ""}${formatRangeLabel(first)}`}
                  aria-hidden={hideMarker || undefined}
                  tabIndex={hideMarker ? -1 : undefined}
                  style={{
                    top: markerTop,
                    visibility: hideMarker ? "hidden" : undefined,
                  }}
                  onClick={(event) => {
                    if (desktop) {
                      const panel = document.getElementById(panelId);
                      if (document.activeElement === event.currentTarget) {
                        panel?.focus({ preventScroll: true });
                      }
                      panel?.scrollIntoView?.({ block: "nearest" });
                    }
                    inspectComment(first.id);
                  }}
                >
                  <MessageSquare aria-hidden="true" />
                </Button>
              )}
              {desktop ? (
                <Box
                  className="margin-card-group"
                  data-margin-card={key}
                  data-expanded={hideMarker || undefined}
                  tabIndex={-1}
                  id={panelId}
                  style={{ marginTop: cardTop }}
                >
                  {cards}
                </Box>
              ) : (
                open && (
                  <Dialog.Root
                    open
                    placement="bottom"
                    onOpenChange={({ open }) => {
                      if (!open) onCloseCommentForm();
                    }}
                    initialFocusEl={() =>
                      document
                        .getElementById(panelId)
                        ?.querySelector("textarea") ?? null
                    }
                    finalFocusEl={() =>
                      marginRef.current?.querySelector(
                        `[data-marker="${key}"]`,
                      ) ?? null
                    }
                  >
                    <Portal>
                      <Dialog.Backdrop />
                      <Dialog.Positioner>
                        <Dialog.Content
                          id={panelId}
                          maxH="70dvh"
                          overflowY="auto"
                        >
                          <Dialog.Header>
                            <Flex
                              justify="space-between"
                              align="center"
                              w="full"
                            >
                              <Dialog.Title>
                                {composing ? "Add comment" : "Comments"}
                              </Dialog.Title>
                              <Dialog.CloseTrigger asChild>
                                <Button size="xs" variant="ghost">
                                  Close
                                </Button>
                              </Dialog.CloseTrigger>
                            </Flex>
                          </Dialog.Header>
                          <Dialog.Body>{cards}</Dialog.Body>
                        </Dialog.Content>
                      </Dialog.Positioner>
                    </Portal>
                  </Dialog.Root>
                )
              )}
            </Box>
          );
        },
      )}
    </Box>
  );
});
