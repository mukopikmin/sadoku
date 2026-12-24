import { Stack } from "@chakra-ui/react";
import type { CommentActions } from "../../api/commentActions";
import { CommentItem } from "../../components/comments/CommentItem";
import type { ActiveComment } from "../../models/comment";
import type { CommentRange } from "./commentRanges";
import { formatRangeLabel } from "./commentRendering";
import { NewCommentForm } from "./NewCommentForm";

export const InlineCommentThread = ({
  actions,
  anchorLine,
  comments,
  composerRange,
  id,
}: {
  actions: CommentActions;
  anchorLine: number;
  comments?: ActiveComment[];
  composerRange?: CommentRange;
  id?: string;
}) => {
  if (!composerRange && !comments?.length) return null;

  return (
    <Stack
      className="comment-thread"
      gap="3"
      id={id}
      tabIndex={id ? -1 : undefined}
    >
      {comments?.map((comment) => (
        <CommentItem
          actions={actions}
          key={comment.id}
          comment={comment}
          lineLabel={formatRangeLabel(comment).replace("line", "Line")}
        />
      ))}
      {composerRange && (
        <NewCommentForm
          key={composerRange.startLine}
          range={composerRange}
          anchorLine={anchorLine}
        />
      )}
    </Stack>
  );
};
