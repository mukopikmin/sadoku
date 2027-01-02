import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { CommentActions } from "../api/commentActions";
import {
  CommentRevisionConflict,
  createComment,
  createReply,
  deleteComment,
  deleteReply,
  exportCommentToGitHub,
  loadComments,
  reopenComment,
  resolveComment,
  updateComment,
  updateReply,
} from "../api/comments";
import type { Comment, CommentsDocument } from "../models/comment";
import {
  commentsQueryKey,
  documentsQueryKey,
  previewDocumentQueryKey,
} from "./previewQueryKeys";
import { usePreviewDocumentQuery } from "./useDocuments";

export const useCommentsQuery = (documentId?: number, enabled = true) =>
  useQuery({
    enabled,
    queryFn:
      documentId === undefined ? skipToken : () => loadComments(documentId),
    queryKey: commentsQueryKey(documentId),
  });

export const useCommentActions = (
  documentId: number,
  displayedRevisionId?: bigint,
): CommentActions => {
  const queryClient = useQueryClient();
  const { data: preview } = usePreviewDocumentQuery(documentId);
  const { data: comments } = useCommentsQuery(documentId);
  const headSha = preview?.githubHeadSha;
  const exportMutation = useMutation({
    mutationFn: ({
      targetDocumentId,
      headSha,
      comment,
      displayedMarkdown,
    }: {
      targetDocumentId: number;
      headSha: string;
      comment: Comment;
      displayedMarkdown: string;
    }) =>
      exportCommentToGitHub(
        targetDocumentId,
        headSha,
        comment,
        displayedMarkdown,
      ),
    retry: false,
  });

  const updateComments = (
    updater: (current: Comment[]) => Comment[],
    targetDocumentId: number,
  ) => {
    queryClient.setQueryData<CommentsDocument>(
      commentsQueryKey(targetDocumentId),
      (current) =>
        current && {
          ...current,
          comments: updater(current.comments),
        },
    );
  };
  const replaceComment = (updated: Comment, targetDocumentId: number) => {
    updateComments(
      (comments) =>
        comments.map((comment) =>
          comment.id === updated.id ? updated : comment,
        ),
      targetDocumentId,
    );
  };
  const refreshDocumentProgress = () => {
    void queryClient.invalidateQueries({ queryKey: documentsQueryKey });
  };

  const createCommentMutation = useMutation({
    mutationFn: ({
      body,
      endLine,
      startLine,
      expectedRevisionId,
      targetDocumentId,
    }: {
      body: string;
      endLine: number;
      startLine: number;
      targetDocumentId: number;
      expectedRevisionId?: bigint;
    }) => {
      return createComment(
        startLine,
        body,
        endLine,
        targetDocumentId,
        expectedRevisionId,
      );
    },
    onError: (error, { targetDocumentId }) => {
      if (error instanceof CommentRevisionConflict) {
        void queryClient.invalidateQueries({
          queryKey: previewDocumentQueryKey(targetDocumentId),
        });
        void queryClient.invalidateQueries({
          queryKey: commentsQueryKey(targetDocumentId),
        });
      }
    },
    onSuccess: (created, { targetDocumentId }) => {
      updateComments(
        (comments) =>
          comments.some(({ id }) => id === created.id)
            ? comments
            : [...comments, created],
        targetDocumentId,
      );
      refreshDocumentProgress();
    },
  });
  const updateCommentMutation = useMutation({
    mutationFn: ({
      body,
      id,
      targetDocumentId,
    }: {
      body: string;
      id: number;
      targetDocumentId: number;
    }) => updateComment(id, body, targetDocumentId),
    onSuccess: (updated, { targetDocumentId }) =>
      replaceComment(updated, targetDocumentId),
  });
  const replyCommentMutation = useMutation({
    mutationFn: ({
      body,
      id,
      targetDocumentId,
    }: {
      body: string;
      id: number;
      targetDocumentId: number;
    }) => createReply(id, body, targetDocumentId),
    onSuccess: (updated, { targetDocumentId }) =>
      replaceComment(updated, targetDocumentId),
  });
  const deleteCommentMutation = useMutation({
    mutationFn: ({
      id,
      targetDocumentId,
    }: {
      id: number;
      targetDocumentId: number;
    }) => deleteComment(id, targetDocumentId),
    onSuccess: (_data, { id, targetDocumentId }) => {
      updateComments(
        (comments) => comments.filter((comment) => comment.id !== id),
        targetDocumentId,
      );
      refreshDocumentProgress();
    },
  });
  const updateReplyMutation = useMutation({
    mutationFn: ({
      body,
      commentId,
      replyId,
      targetDocumentId,
    }: {
      body: string;
      commentId: number;
      replyId: number;
      targetDocumentId: number;
    }) => updateReply(commentId, replyId, body, targetDocumentId),
    onSuccess: (updated, { targetDocumentId }) =>
      replaceComment(updated, targetDocumentId),
  });
  const deleteReplyMutation = useMutation({
    mutationFn: ({
      commentId,
      replyId,
      targetDocumentId,
    }: {
      commentId: number;
      replyId: number;
      targetDocumentId: number;
    }) => deleteReply(commentId, replyId, targetDocumentId),
    onSuccess: (_data, { commentId, replyId, targetDocumentId }) => {
      updateComments(
        (comments) =>
          comments.map((comment) =>
            comment.id === commentId
              ? {
                  ...comment,
                  replies: (comment.replies ?? []).filter(
                    (reply) => reply.id !== replyId,
                  ),
                }
              : comment,
          ),
        targetDocumentId,
      );
    },
  });
  const resolveCommentMutation = useMutation({
    mutationFn: ({
      id,
      targetDocumentId,
    }: {
      id: number;
      targetDocumentId: number;
    }) => resolveComment(id, targetDocumentId),
    onSuccess: (updated, { targetDocumentId }) => {
      replaceComment(updated, targetDocumentId);
      refreshDocumentProgress();
    },
  });
  const reopenCommentMutation = useMutation({
    mutationFn: ({
      id,
      targetDocumentId,
    }: {
      id: number;
      targetDocumentId: number;
    }) => reopenComment(id, targetDocumentId),
    onSuccess: (updated, { targetDocumentId }) => {
      replaceComment(updated, targetDocumentId);
      refreshDocumentProgress();
    },
  });

  return {
    onExportComment:
      preview && headSha && headSha === comments?.githubHeadSha
        ? async (id) => {
            const comment = comments.comments.find((item) => item.id === id);
            if (!comment) throw new Error("Comment not found.");
            return await exportMutation.mutateAsync({
              targetDocumentId: documentId,
              headSha,
              displayedMarkdown: preview.markdown,
              comment,
            });
          }
        : undefined,
    onCreateComment: async (startLine, body, endLine) => {
      await createCommentMutation.mutateAsync({
        body,
        endLine,
        startLine,
        expectedRevisionId: displayedRevisionId,
        targetDocumentId: documentId,
      });
    },
    onDeleteComment: async (id) => {
      await deleteCommentMutation.mutateAsync({
        id,
        targetDocumentId: documentId,
      });
    },
    onDeleteReply: async (commentId, replyId) => {
      await deleteReplyMutation.mutateAsync({
        commentId,
        replyId,
        targetDocumentId: documentId,
      });
    },
    onReopenComment: async (id) => {
      await reopenCommentMutation.mutateAsync({
        id,
        targetDocumentId: documentId,
      });
    },
    onReplyComment: async (id, body) => {
      await replyCommentMutation.mutateAsync({
        body,
        id,
        targetDocumentId: documentId,
      });
    },
    onResolveComment: async (id) => {
      await resolveCommentMutation.mutateAsync({
        id,
        targetDocumentId: documentId,
      });
    },
    onUpdateComment: async (id, body) => {
      await updateCommentMutation.mutateAsync({
        body,
        id,
        targetDocumentId: documentId,
      });
    },
    onUpdateReply: async (commentId, replyId, body) => {
      await updateReplyMutation.mutateAsync({
        body,
        commentId,
        replyId,
        targetDocumentId: documentId,
      });
    },
  };
};
