import { useCommentActions, useCommentsQuery } from "../../hooks/useComments";
import { isUnresolvedComment } from "../../models/comment";
import { MarkdownPreview, type MarkdownPreviewProps } from "./MarkdownPreview";
import { useTableLayouts } from "../../hooks/useTableLayouts";
import { TableLayoutContext } from "../../markdown/tableLayoutContext";
import { memo } from "react";

type MarkdownPreviewPageProps = Pick<
  MarkdownPreviewProps,
  | "linkedCommentId"
  | "inlineComments"
  | "documentPath"
  | "markdown"
  | "previousMarkdown"
  | "showHtmlComments"
  | "theme"
  | "urlTransform"
  | "wideLayout"
> & { documentId?: number; revisionId?: bigint };

export const MarkdownPreviewPage = memo(function MarkdownPreviewPage({
  documentId,
  linkedCommentId,
  inlineComments,
  documentPath,
  markdown,
  previousMarkdown,
  revisionId,
  showHtmlComments,
  theme,
  urlTransform,
  wideLayout,
}: MarkdownPreviewPageProps) {
  const commentsQuery = useCommentsQuery(documentId);
  const actions = useCommentActions(documentId, revisionId);
  const tableLayouts = useTableLayouts(documentId, markdown, documentPath);
  if (!commentsQuery.data) return null;

  const unresolvedComments =
    commentsQuery.data.comments.filter(isUnresolvedComment);
  return (
    <TableLayoutContext.Provider value={tableLayouts}>
      <MarkdownPreview
        linkedCommentId={linkedCommentId}
        inlineComments={inlineComments}
        actions={actions}
        comments={unresolvedComments}
        documentPath={documentPath}
        markdown={markdown}
        previousMarkdown={previousMarkdown}
        showHtmlComments={showHtmlComments}
        theme={theme}
        urlTransform={urlTransform}
        wideLayout={wideLayout}
      />
    </TableLayoutContext.Provider>
  );
});
