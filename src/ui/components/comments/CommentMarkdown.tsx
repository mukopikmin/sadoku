import { Box } from "@chakra-ui/react";
import { useMemo, useRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import {
  sharedMarkdownComponents,
  sharedMarkdownRehypePlugins,
  sharedMarkdownRemarkPlugins,
} from "../../markdown/markdownRenderers";
import { useMermaidRendering } from "../../markdown/useMermaidRendering";
import { remarkSuggestions } from "../../markdown/remarkSuggestions";
import { remarkCommentBreaks } from "../../markdown/remarkCommentBreaks";
import { renderMarkdownPre } from "../../markdown/renderers/pre";

export type CommentMarkdownProps = {
  children: string;
  sourceText?: string;
  suggestionCommentId?: number;
};

export const CommentMarkdown = ({
  children,
  sourceText,
  suggestionCommentId,
}: CommentMarkdownProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const components = useMemo<Components>(() => {
    if (suggestionCommentId === undefined) return sharedMarkdownComponents;
    return {
      ...sharedMarkdownComponents,
      pre: ({ children, node: _node, ...props }) =>
        renderMarkdownPre(props, children, suggestionCommentId),
    };
  }, [suggestionCommentId]);

  useMermaidRendering(containerRef, [children]);

  return (
    <Box
      className="comment-markdown-body comment-body-markdown"
      fontSize="comment"
      ref={containerRef}
    >
      <ReactMarkdown
        components={components}
        rehypePlugins={sharedMarkdownRehypePlugins}
        remarkPlugins={[
          ...sharedMarkdownRemarkPlugins,
          remarkCommentBreaks,
          [remarkSuggestions, { sourceText }],
        ]}
      >
        {children}
      </ReactMarkdown>
    </Box>
  );
};
