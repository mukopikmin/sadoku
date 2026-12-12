import { Stack } from "@chakra-ui/react";
import { CommentItem } from "../../components/comments/CommentItem";
import {
  formatRangeLabel,
  useCommentRenderingContext,
} from "./commentRendering";
import { ReadOnlyMarkdownPreview } from "../../pages/markdown/ReadOnlyMarkdownPreview";
import { DocumentDiffBlock } from "../DocumentDiffBlock";
export const DeletedMarkdownBlock = ({
  markdown,
  previousStartLine,
  previousEndLine,
  documentPath,
  showHtmlComments,
  theme,
}: {
  markdown: string;
  previousStartLine: number;
  previousEndLine: number;
  documentPath?: string;
  showHtmlComments: boolean;
  theme: "dark" | "default";
}) => {
  const { actions, inlineDeletedComments } = useCommentRenderingContext();
  const comments = inlineDeletedComments?.get(previousStartLine);
  return (
    <DocumentDiffBlock
      kind="deletion"
      previousRange={{ startLine: previousStartLine, endLine: previousEndLine }}
    >
      <ReadOnlyMarkdownPreview
        markdown={markdown}
        documentPath={documentPath}
        showHtmlComments={showHtmlComments}
        theme={theme}
      />
      {Boolean(comments?.length) && (
        <Stack className="comment-thread" gap="3">
          {comments?.map((comment) => (
            <CommentItem
              actions={actions}
              comment={comment}
              key={comment.id}
              lineLabel={`Previously ${formatRangeLabel(comment)}`}
              showState
            />
          ))}
        </Stack>
      )}
    </DocumentDiffBlock>
  );
};
