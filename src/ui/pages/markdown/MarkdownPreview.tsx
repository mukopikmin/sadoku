import {
  Box,
  Button,
  DataList,
  Stack,
  Text,
  Textarea,
  useBreakpointValue,
} from "@chakra-ui/react";
import { type ReactNode, type RefObject } from "react";
import type { UrlTransform } from "react-markdown";
import type { CommentActions } from "../../api/commentActions";
import type { UnresolvedComment } from "../../models/comment";
import { CommentableBlock } from "../../markdown/commentable/CommentableBlock";
import { CommentableMarkdown } from "../../markdown/commentable/CommentableMarkdown";
import { getCommentableBlockProps } from "../../markdown/commentable/commentableMarkdownComponents";
import { CommentRenderingContext } from "../../markdown/commentable/commentRendering";
import { useCommentHighlightInteraction } from "../../markdown/commentable/useCommentHighlightInteraction";
import { useRangeHighlightLayouts } from "../../markdown/commentable/useCommentableBlockLayout";
import type { RangeHighlight } from "../../markdown/commentable/commentRanges";
import { HighlightOverlay } from "../../markdown/HighlightOverlay";
import { RawMarkdownDialog } from "./RawMarkdownDialog";
import { DocumentDiffBlock } from "../../markdown/DocumentDiffBlock";
import { DeletedMarkdownBlock } from "../../markdown/commentable/DeletedMarkdownBlock";
import { useMarkdownPreview } from "./useMarkdownPreview";

import { CommentMargin } from "./CommentMargin";

export type MarkdownPreviewProps = {
  linkedCommentId?: number;
  inlineComments?: boolean;
  actions: CommentActions;
  comments: UnresolvedComment[];
  documentPath?: string;
  markdown: string;
  previousMarkdown?: string;
  showHtmlComments: boolean;
  theme: "dark" | "default";
  urlTransform?: UrlTransform;
  wideLayout?: boolean;
};

export const MarkdownPreview = ({
  linkedCommentId,
  inlineComments: preferInlineComments = false,
  actions,
  comments,
  documentPath,
  markdown,
  previousMarkdown,
  showHtmlComments,
  theme,
  urlTransform,
  wideLayout = false,
}: MarkdownPreviewProps) => {
  const canShowMargin = useBreakpointValue(
    { base: false, lg: wideLayout, "2xl": true },
    { fallback: "2xl" },
  );
  const inlineComments = preferInlineComments || !canShowMargin;
  const preview = useMarkdownPreview({
    linkedCommentId,
    inlineComments,
    actions,
    comments,
    documentPath,
    markdown,
    previousMarkdown,
    showHtmlComments,
    theme,
  });
  const {
    frontMatter,
    previousFrontMatter,
    frontMatterChanged,
    renderedMarkdown,
    previousRenderedMarkdown,
    previewRef,
    selectionAnchorRef,
    commentRenderingContext,
    deletedCommentsByLine,
    raw,
  } = preview;

  return (
    <CommentRenderingContext.Provider value={commentRenderingContext}>
      <Box
        className="review-layout"
        data-wide-review={(wideLayout && !inlineComments) || undefined}
        data-inline-comments={inlineComments || undefined}
      >
        {preview.unplacedDraft && (
          <Stack role="alert" gap="2">
            <Text>
              The selected text changed. Copy your draft and select the text
              again.
            </Text>
            <Textarea
              aria-label="Unplaced comment draft"
              readOnly
              value={preview.unplacedDraft}
            />
            <Button
              alignSelf="start"
              size="sm"
              variant="outline"
              onClick={preview.dismissDraft}
            >
              Dismiss draft
            </Button>
          </Stack>
        )}
        <RawMarkdownDialog
          markdown={markdown}
          onOpenChange={(open) => {
            if (!open) preview.closeRaw();
          }}
          open={raw.status === "open"}
          range={raw.status === "open" ? raw.range : undefined}
          theme={theme}
        />
        <Box className="document-paper">
          <InteractivePreview
            inspecting={preview.inspectedId !== undefined}
            diff={previousMarkdown !== undefined}
            previewRef={previewRef}
            selectionAnchorRef={selectionAnchorRef}
            ranges={commentRenderingContext.rangeHighlights}
          >
            {frontMatterChanged &&
              previousFrontMatter &&
              previousMarkdown !== undefined && (
                <DeletedMarkdownBlock
                  previousStartLine={1}
                  previousEndLine={previousFrontMatter.endLine}
                  documentPath={documentPath}
                  markdown={previousMarkdown
                    .split(/\r?\n/)
                    .slice(0, previousFrontMatter.endLine)
                    .join("\n")}
                  showHtmlComments={showHtmlComments}
                  theme={theme}
                />
              )}
            {frontMatter && (
              <FrontMatterDiff changed={frontMatterChanged}>
                <DataList.Root
                  orientation={{ base: "vertical", md: "horizontal" }}
                  gap="0"
                >
                  {frontMatter.items.map((item) => (
                    <CommentableBlock
                      {...getCommentableBlockProps(commentRenderingContext, {
                        startLine: item.startLine,
                        endLine: item.endLine,
                      })}
                      key={`${item.key}-${item.startLine}`}
                    >
                      <DataList.Item
                        alignItems="start"
                        gap={{ base: "1", md: "2" }}
                        py="1"
                      >
                        <DataList.ItemLabel minW={{ md: "auto" }}>
                          {item.key}
                        </DataList.ItemLabel>
                        <DataList.ItemValue
                          minW="0"
                          overflowWrap="anywhere"
                          whiteSpace="pre-wrap"
                        >
                          {item.value}
                        </DataList.ItemValue>
                      </DataList.Item>
                    </CommentableBlock>
                  ))}
                </DataList.Root>
              </FrontMatterDiff>
            )}
            <CommentableMarkdown
              staleComments={preview.staleComments}
              documentPath={documentPath}
              previousMarkdown={previousRenderedMarkdown}
              showHtmlComments={showHtmlComments}
              theme={theme}
              urlTransform={urlTransform}
            >
              {renderedMarkdown}
            </CommentableMarkdown>
          </InteractivePreview>
        </Box>
        {!inlineComments && (
          <CommentMargin
            inspectedId={preview.inspectedId}
            inspectComment={preview.inspectComment}
            previewRef={previewRef}
            deleted={deletedCommentsByLine}
          />
        )}
      </Box>
    </CommentRenderingContext.Provider>
  );
};

// Keep pointer and focus updates local to the overlay so the Markdown children
// retain their identity as the highlighted block changes.
const InteractivePreview = ({
  children,
  diff,
  inspecting,
  previewRef,
  selectionAnchorRef,
  ranges,
}: {
  children: ReactNode;
  diff: boolean;
  inspecting: boolean;
  previewRef: RefObject<HTMLDivElement | null>;
  selectionAnchorRef: RefObject<HTMLDivElement | null>;
  ranges: readonly RangeHighlight[];
}) => {
  const { interactionRange, interactionProps } =
    useCommentHighlightInteraction();
  const layouts = useRangeHighlightLayouts(
    previewRef,
    ranges,
    interactionRange,
    children,
  );
  return (
    <Box
      {...interactionProps}
      className="markdown-preview"
      data-inspecting-comment={inspecting || undefined}
      data-document-diff={diff ? "" : undefined}
      ref={previewRef}
    >
      <HighlightOverlay
        layouts={layouts}
        selectionAnchorRef={selectionAnchorRef}
      />
      {children}
    </Box>
  );
};

const FrontMatterDiff = ({
  changed,
  children,
}: {
  changed: boolean;
  children: ReactNode;
}) =>
  changed ? (
    <DocumentDiffBlock kind="addition">{children}</DocumentDiffBlock>
  ) : (
    children
  );
