import { List } from "@chakra-ui/react";
import { Children, createElement, isValidElement, useContext } from "react";
import type React from "react";
import type { Components } from "react-markdown";
import {
  renderMarkdownBlockquote,
  renderMarkdownHeading,
  renderMarkdownHorizontalRule,
  renderMarkdownHtmlComment,
  renderMarkdownParagraph,
  renderMarkdownPre,
  renderMarkdownTable,
  sharedMarkdownComponents,
} from "../markdownRenderers";
import { CommentableBlock } from "./CommentableBlock";
import {
  CommentableTableHeader,
  CommentableTableRow,
} from "./CommentableTable";
import {
  type CommentableComponentProps,
  getCommentableBlockProps,
  getSourceLine,
  getSourceRange,
  SourceLineContext,
  QuoteContext,
  useCommentRenderingContext,
} from "./commentRendering";

type ListElementProps = {
  node?: { tagName?: string };
};

const isListElement = (
  child: React.ReactNode,
): child is React.ReactElement<ListElementProps> =>
  isValidElement<ListElementProps>(child) &&
  (child.type === "ol" ||
    child.type === "ul" ||
    child.props.node?.tagName === "ol" ||
    child.props.node?.tagName === "ul");

const splitListItemChildren = (
  children: React.ReactNode,
): { itemChildren: React.ReactNode[]; nestedLists: React.ReactNode[] } => {
  const itemChildren: React.ReactNode[] = [];
  const nestedLists: React.ReactNode[] = [];
  for (const child of Children.toArray(children)) {
    if (isListElement(child)) nestedLists.push(child);
    else itemChildren.push(child);
  }
  return { itemChildren, nestedLists };
};

const createCommentableComponent = (
  tagName: string,
  renderElement?: (
    elementProps: Omit<CommentableComponentProps, "children" | "node">,
    children: React.ReactNode,
    node?: CommentableComponentProps["node"],
  ) => React.ReactNode,
  isHeading = false,
) => {
  return ({ children, node, ...elementProps }: CommentableComponentProps) => {
    const context = useCommentRenderingContext();
    const ancestorSourceLines = useContext(SourceLineContext);
    const sourceRange = getSourceRange({ node });
    const element = renderElement
      ? renderElement(elementProps, children, node)
      : createElement(tagName, elementProps, children);
    if (!sourceRange || ancestorSourceLines.has(sourceRange.startLine)) {
      return element;
    }

    return (
      <CommentableBlock
        key={sourceRange.startLine}
        {...getCommentableBlockProps(context, sourceRange)}
        headingId={
          isHeading && typeof elementProps.id === "string"
            ? elementProps.id
            : undefined
        }
      >
        {element}
      </CommentableBlock>
    );
  };
};

const createCommentableListItem = () => {
  return ({ children, node, ...elementProps }: CommentableComponentProps) => {
    const context = useCommentRenderingContext();
    const ancestorSourceLines = useContext(SourceLineContext);
    const line = getSourceLine({ node });
    const { itemChildren, nestedLists } = splitListItemChildren(children);
    if (line === undefined || ancestorSourceLines.has(line)) {
      return <List.Item {...elementProps}>{children}</List.Item>;
    }

    return (
      <List.Item {...elementProps}>
        <CommentableBlock
          key={line}
          {...getCommentableBlockProps(context, {
            startLine: line,
            endLine: line,
          })}
          className="commentable-list-item"
        >
          {itemChildren}
        </CommentableBlock>
        {nestedLists}
      </List.Item>
    );
  };
};

const createCommentablePre = () => {
  return ({ children, node, ...elementProps }: CommentableComponentProps) => {
    const context = useCommentRenderingContext();
    const ancestorSourceLines = useContext(SourceLineContext);
    const sourceRange = getSourceRange({ node });
    const element = renderMarkdownPre(elementProps, children, true);
    if (!sourceRange || ancestorSourceLines.has(sourceRange.startLine)) {
      return element;
    }

    return (
      <CommentableBlock
        key={sourceRange.startLine}
        {...getCommentableBlockProps(context, sourceRange)}
      >
        {element}
      </CommentableBlock>
    );
  };
};

const CommentableQuote = createCommentableComponent(
  "blockquote",
  renderMarkdownBlockquote,
);

const ReviewQuote = ({
  children,
  node: _node,
  ...props
}: CommentableComponentProps) => (
  <QuoteContext.Provider value={true}>
    {renderMarkdownBlockquote(props, children)}
  </QuoteContext.Provider>
);

export const createCommentableMarkdownComponents = (): Components & {
  "review-quote": typeof ReviewQuote;
  "html-comment": ReturnType<typeof createCommentableComponent>;
} => ({
  a: sharedMarkdownComponents.a,
  "review-quote": ReviewQuote,
  blockquote: (props: CommentableComponentProps) => (
    <QuoteContext.Provider value={!props["data-markdown-alert"]}>
      <CommentableQuote {...props} />
    </QuoteContext.Provider>
  ),
  h1: createCommentableComponent(
    "h1",
    (elementProps, children) =>
      renderMarkdownHeading("h1", elementProps, children),
    true,
  ),
  h2: createCommentableComponent(
    "h2",
    (elementProps, children) =>
      renderMarkdownHeading("h2", elementProps, children),
    true,
  ),
  h3: createCommentableComponent(
    "h3",
    (elementProps, children) =>
      renderMarkdownHeading("h3", elementProps, children),
    true,
  ),
  h4: createCommentableComponent(
    "h4",
    (elementProps, children) =>
      renderMarkdownHeading("h4", elementProps, children),
    true,
  ),
  h5: createCommentableComponent(
    "h5",
    (elementProps, children) =>
      renderMarkdownHeading("h5", elementProps, children),
    true,
  ),
  h6: createCommentableComponent(
    "h6",
    (elementProps, children) =>
      renderMarkdownHeading("h6", elementProps, children),
    true,
  ),
  hr: createCommentableComponent("hr", renderMarkdownHorizontalRule),
  "html-comment": createCommentableComponent(
    "html-comment",
    renderMarkdownHtmlComment,
  ),
  input: sharedMarkdownComponents.input,
  li: createCommentableListItem(),
  img: sharedMarkdownComponents.img,
  ol: sharedMarkdownComponents.ol,
  ul: sharedMarkdownComponents.ul,
  p: createCommentableComponent("p", renderMarkdownParagraph),
  pre: createCommentablePre(),
  table: ({ children, node, ...props }) =>
    renderMarkdownTable(
      props,
      children,
      getSourceLine({ node }),
      "commentable-table",
    ),
  tbody: sharedMarkdownComponents.tbody,
  td: sharedMarkdownComponents.td,
  th: sharedMarkdownComponents.th,
  thead: CommentableTableHeader,
  tr: CommentableTableRow,
  code: sharedMarkdownComponents.code,
});

export { getCommentableBlockProps } from "./commentRendering";
