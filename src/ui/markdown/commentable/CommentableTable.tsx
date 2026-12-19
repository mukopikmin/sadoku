import { MarkdownTableRow, renderMarkdownTable } from "../renderers/table";
import { Table } from "@chakra-ui/react";
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useId,
} from "react";
import { CommentableBlock } from "./CommentableBlock";
import { InlineCommentThread } from "./InlineCommentThread";
import {
  getCommentableBlockProps,
  getSourceLine,
  getSourceRange,
  SourceLineContext,
  useCommentRenderingContext,
} from "./commentRendering";
import type { MarkdownComponentProps } from "../rendererTypes";

const TableThreadPrefixContext = createContext<string | undefined>(undefined);

export const CommentableTable = ({
  children,
  node,
  ...props
}: MarkdownComponentProps<"table">) => {
  const context = useCommentRenderingContext();
  const ancestors = useContext(SourceLineContext);
  const threadPrefix = useId();
  const rows = context.inlineComments
    ? node?.children.flatMap((section) =>
        section.type === "element" &&
        (section.tagName === "thead" || section.tagName === "tbody")
          ? section.children
          : [],
      )
    : undefined;

  return (
    <TableThreadPrefixContext.Provider value={threadPrefix}>
      {renderMarkdownTable(
        props,
        children,
        getSourceLine({ node }),
        "commentable-table",
      )}
      {rows?.map((row) => {
        if (row.type !== "element" || row.tagName !== "tr") return null;
        const range = getSourceRange({ node: row });
        if (!range || ancestors.has(range.startLine)) return null;
        const { startLine } = range;
        if (
          !context.commentsByLine.has(startLine) &&
          context.actionLine !== startLine
        )
          return null;
        const { inlineThreadComments, isAdding } = getCommentableBlockProps(
          context,
          range,
        );
        return (
          <InlineCommentThread
            key={startLine}
            id={`${threadPrefix}-${startLine}`}
            actions={context.actions}
            anchorLine={startLine}
            comments={inlineThreadComments}
            composerRange={isAdding ? context.activeRange : undefined}
          />
        );
      })}
    </TableThreadPrefixContext.Provider>
  );
};

export const CommentableTableRow = ({
  children,
  node,
  ...props
}: MarkdownComponentProps<"tr">) => {
  const context = useCommentRenderingContext();
  const ancestors = useContext(SourceLineContext);
  const threadPrefix = useContext(TableThreadPrefixContext);
  const sourceRange = getSourceRange({ node });
  if (!sourceRange || ancestors.has(sourceRange.startLine)) {
    return <MarkdownTableRow {...props}>{children}</MarkdownTableRow>;
  }
  const cells = Children.toArray(children).filter(isValidElement);
  const block = getCommentableBlockProps(context, sourceRange);
  const viewThreadId =
    threadPrefix && block.inlineThreadComments?.length
      ? `${threadPrefix}-${sourceRange.startLine}`
      : undefined;
  return (
    <CommentableBlock
      {...block}
      viewThreadId={viewThreadId}
      renderLayout={({ blockProps, content, anchor, contentProps }) =>
        content(
          anchor(
            <MarkdownTableRow
              {...props}
              {...blockProps}
              className={`${blockProps.className} commentable-content`}
              aria-description={
                viewThreadId
                  ? "Press Enter to show comments for this row."
                  : undefined
              }
              aria-details={viewThreadId}
              aria-keyshortcuts={viewThreadId ? "Enter" : undefined}
              tabIndex={viewThreadId ? 0 : props.tabIndex}
              {...contentProps}
            >
              {cells}
            </MarkdownTableRow>,
          ),
        )
      }
    >
      {children}
    </CommentableBlock>
  );
};

export const CommentableTableHeader = ({
  node,
  ...props
}: MarkdownComponentProps<"thead">) => {
  const context = useCommentRenderingContext();
  const range = getSourceRange({ node });
  const block = range ? getCommentableBlockProps(context, range) : undefined;
  return (
    <Table.Header
      {...props}
      bg={
        block && (block.hasRangeHighlight || block.comments.length > 0)
          ? "transparent"
          : undefined
      }
      _hover={{ bg: "transparent" }}
      _focusWithin={{ bg: "transparent" }}
    />
  );
};
