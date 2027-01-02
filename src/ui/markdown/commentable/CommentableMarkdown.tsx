import { useMemo, type ReactNode } from "react";
import type { StaleComment } from "../../models/comment";
import { DocumentDiffBlock } from "../DocumentDiffBlock";
import { remarkQuoteLines } from "./remarkQuoteLines";
import { remarkDocumentDiff } from "../remarkDocumentDiff";
import { DeletedMarkdownBlock } from "./DeletedMarkdownBlock";
import type { Components, UrlTransform } from "react-markdown";
import ReactMarkdown from "react-markdown";
import rehypeAutolinkHeadings, {
  type Options as AutolinkOptions,
} from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import {
  sharedMarkdownRehypePlugins,
  sharedMarkdownRemarkPlugins,
} from "../markdownRenderers";
import { createCommentableMarkdownComponents } from "./commentableMarkdownComponents";
import { DocumentMarkdownImage } from "../renderers/image";

const headingLinkOptions: AutolinkOptions = {
  behavior: "wrap",
  properties: { className: ["heading-anchor"] },
  test: (heading) =>
    !heading.children.some(
      (child) => child.type === "element" && child.tagName === "a",
    ),
};

type CommentableMarkdownProps = {
  children: string;
  showHtmlComments: boolean;
  previousMarkdown?: string;
  staleComments: readonly StaleComment[];
  documentPath?: string;
  theme: "dark" | "default";
  urlTransform?: UrlTransform;
};

export const CommentableMarkdown = ({
  children,
  showHtmlComments,
  previousMarkdown,
  staleComments,
  documentPath,
  theme,
  urlTransform,
}: CommentableMarkdownProps) => {
  const components = useMemo<Components>(() => {
    const markdownComponents = createCommentableMarkdownComponents();
    if (!showHtmlComments) {
      markdownComponents["html-comment"] = () => null;
    }
    return {
      ...markdownComponents,
      img: DocumentMarkdownImage,
      "revision-inline-deletion": ({
        removedText,
      }: {
        removedText: string;
      }) => <del className="revision-inline-deletion">{removedText}</del>,
      "revision-addition": ({ children }: { children?: ReactNode }) => (
        <DocumentDiffBlock kind="addition">{children}</DocumentDiffBlock>
      ),
      "revision-deletion": ({
        markdown,
        previousStartLine,
        previousEndLine,
      }: {
        markdown?: string;
        previousStartLine: number;
        previousEndLine: number;
      }) => (
        <DeletedMarkdownBlock
          markdown={markdown ?? ""}
          previousStartLine={previousStartLine}
          previousEndLine={previousEndLine}
          documentPath={documentPath}
          showHtmlComments={showHtmlComments}
          theme={theme}
        />
      ),
    };
  }, [documentPath, showHtmlComments, theme]);

  return (
    <ReactMarkdown
      components={components}
      urlTransform={urlTransform}
      rehypePlugins={[
        rehypeSlug,
        [rehypeAutolinkHeadings, headingLinkOptions],
        ...sharedMarkdownRehypePlugins,
      ]}
      remarkPlugins={
        previousMarkdown === undefined
          ? [...sharedMarkdownRemarkPlugins, remarkQuoteLines]
          : [
              ...sharedMarkdownRemarkPlugins,
              [
                remarkDocumentDiff,
                {
                  previous: previousMarkdown,
                  current: children,
                  staleComments,
                },
              ],
              remarkQuoteLines,
            ]
      }
    >
      {children}
    </ReactMarkdown>
  );
};
