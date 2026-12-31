import { useRef, useState } from "react";
import type { CommentActions } from "../../api/commentActions";
import type { Comment } from "../../models/comment";
import { useCommentBulkActions } from "./useCommentBulkActions";
import { type CommentFilter, useCommentFilter } from "./useCommentFilter";

type BulkConfirmation =
  | { operation: "delete" }
  | {
      operation: "export";
      comments: Comment[];
      githubHeadSha?: string;
      skippedCount: number;
    };

export const useCommentList = (
  comments: Comment[],
  actions: CommentActions,
  githubHeadSha?: string,
) => {
  const commentFilter = useCommentFilter(comments);
  const bulk = useCommentBulkActions(commentFilter.visibleComments, actions);
  const confirming = useRef(false);
  const [confirmation, setConfirmation] = useState<BulkConfirmation | null>(
    null,
  );
  const exportChanged =
    confirmation?.operation === "export" &&
    (!actions.onExportComment ||
      confirmation.githubHeadSha !== githubHeadSha ||
      confirmation.comments.length !== bulk.exportableComments.length ||
      confirmation.comments.some((comment, index) => {
        const current = bulk.exportableComments[index];
        return (
          comment.id !== current.id ||
          comment.createdAt !== current.createdAt ||
          comment.body !== current.body ||
          comment.startLine !== current.startLine ||
          comment.endLine !== current.endLine
        );
      }));
  const selectFilter = (filter: CommentFilter) => {
    if (confirming.current || bulk.isPending || confirmation) return;
    bulk.clearSelection();
    commentFilter.toggleFilter(filter);
  };

  return {
    commentFilter,
    canResolve: bulk.selectedComments.some(
      (comment) => comment.state !== "resolved",
    ),
    canReopen: bulk.selectedComments.some(
      (comment) => comment.state === "resolved",
    ),
    bulk,
    confirmation,
    exportChanged,
    selectFilter,
    setConfirmation: (operation: BulkConfirmation["operation"] | null) => {
      if (confirming.current || bulk.isPending) return;
      if (operation === "export") {
        if (!actions.onExportComment || bulk.exportableComments.length === 0)
          return;
        setConfirmation({
          operation,
          comments: bulk.exportableComments,
          githubHeadSha,
          skippedCount:
            bulk.selectedIds.length - bulk.exportableComments.length,
        });
      } else {
        setConfirmation(operation ? { operation } : null);
      }
    },
    confirm: async () => {
      if (
        !confirmation ||
        confirming.current ||
        bulk.isPending ||
        exportChanged
      )
        return;
      confirming.current = true;
      try {
        await bulk.run(confirmation.operation);
        setConfirmation(null);
      } finally {
        confirming.current = false;
      }
    },
  };
};
