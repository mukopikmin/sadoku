import {
  type Comment,
  type CommentReply,
  type CommentsDocument,
  type CommentSource,
  type GitHubCommentExport,
} from "../models/comment";
import { parseGitHubHeadSha } from "./document";
import { Code, ConnectError } from "@connectrpc/connect";
import { connectHttpStatus, previewClient } from "./connect";

import type {
  Comment as CommentMessage,
  CommentAuthor,
  CommentReply as ReplyMessage,
  CommentsDocument as CommentsMessage,
} from "../gen/sadoku/preview/v1/preview_pb";

const commentId = (id: bigint): number => {
  const value = Number(id);
  if (!Number.isSafeInteger(value) || value < 1)
    throw new Error("Invalid comment ID.");
  return value;
};

const commentAuthor = (author?: CommentAuthor): Comment["author"] => {
  if (author?.type !== "human" && author?.type !== "bot") {
    throw new Error("Invalid comment author.");
  }
  return { type: author.type };
};

const toCommentReply = (response: ReplyMessage): CommentReply => ({
  author: commentAuthor(response.author),
  body: response.body,
  createdAt: response.createdAt,
  id: commentId(response.id),
  ...(response.reviewRequested === true ? { reviewRequested: true } : {}),
  updatedAt: response.updatedAt,
});

const toCurrentSource = (response: CommentMessage): CommentSource => {
  if (response.sourceDeleted === true) return { state: "deleted" };
  if (response.stale || response.currentSourceText === undefined) {
    return { state: "unavailable" };
  }
  return { state: "available", text: response.currentSourceText };
};

export const toComment = (response: CommentMessage): Comment => {
  const common = {
    currentSource: toCurrentSource(response),
    author: commentAuthor(response.author),
    body: response.body,
    createdAt: response.createdAt,
    endLine: response.endLine,
    id: commentId(response.id),
    originalEndLine: response.originalEndLine,
    originalStartLine: response.originalStartLine,
    replies: response.replies.map(toCommentReply),
    sourceHash: response.sourceHash,
    sourceText: response.sourceText,
    startLine: response.startLine,
    updatedAt: response.updatedAt,
  };

  if (response.resolved) {
    return {
      ...common,
      resolvedAt: response.resolvedAt,
      resolvedBy: response.resolvedBy && commentAuthor(response.resolvedBy),
      state: "resolved",
    };
  }
  return { ...common, state: response.stale ? "stale" : "active" };
};

export const toCommentsDocument = (
  response: CommentsMessage,
): CommentsDocument => ({
  ...(response.githubHeadSha === undefined
    ? {}
    : { githubHeadSha: parseGitHubHeadSha(response.githubHeadSha) }),
  comments: response.comments.map(toComment),
  filePath: response.filePath,
});

const githubExportMessages = {
  export_review_out_of_sync:
    "The GitHub pending review or comment changed, or targets an older revision or different lines. Check the review on GitHub before retrying.",
  export_markdown_changed:
    "The displayed Markdown differs from the remote document. Refresh and review it before saving.",
  export_unavailable: "Only an open GitHub PR can receive comments.",
  export_out_of_sync:
    "The preview or comment is out of sync. Refresh and review it before saving.",
  export_comment_not_found: "Comment not found. Refresh the preview.",
  export_comment_ineligible:
    "Only active human parent comments can be saved to a GitHub review. Replies are excluded.",
  export_outside_diff:
    "The selected lines are outside a single available PR diff hunk.",
  export_busy:
    "A comment is already being saved to the GitHub review. Try again after it finishes.",
  export_json_required:
    "The save request could not be read. Refresh the preview and try again.",
  export_invalid_request:
    "The save request is invalid. Refresh the preview and try again.",
  export_document_not_found: "Document not found. Refresh the preview.",
  export_failed:
    "Could not save to the GitHub review. Check your connection, GitHub authentication and the review on GitHub before retrying.",
};

const githubExportErrorMessage = (value: unknown): string => {
  const code = (value as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === "string" && Object.hasOwn(githubExportMessages, code)
    ? githubExportMessages[code as keyof typeof githubExportMessages]
    : githubExportMessages.export_failed;
};

export class CommentRevisionConflict extends Error {
  constructor() {
    super("The document changed. Review the selected text before posting.");
  }
}

const commentRequest = async <T>(
  promise: Promise<T>,
  operation: string,
): Promise<T> => {
  try {
    return await promise;
  } catch (error) {
    if (
      operation === "create comment" &&
      ConnectError.from(error).code === Code.Aborted
    ) {
      throw new CommentRevisionConflict();
    }
    throw new Error(`Failed to ${operation}: ${connectHttpStatus(error)}`);
  }
};

export const exportCommentToGitHub = async (
  documentId: number,
  headSha: string,
  comment: Comment,
  displayedMarkdown: string,
): Promise<GitHubCommentExport> => {
  let value;
  try {
    value = await previewClient.exportCommentToGitHub({
      documentId: BigInt(documentId),
      commentId: BigInt(comment.id),
      headSha,
      displayedMarkdown,
      createdAt: comment.createdAt,
      body: comment.body,
      startLine: comment.startLine,
      endLine: comment.endLine,
    });
  } catch (error) {
    const message = ConnectError.from(error).rawMessage;
    let detail: unknown;
    try {
      detail = JSON.parse(message);
    } catch {
      detail = undefined;
    }
    throw new Error(githubExportErrorMessage(detail));
  }
  if (
    typeof value?.url !== "string" ||
    !/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+(?:\/files|#discussion_r\d+)$/.test(
      value.url,
    ) ||
    (value.state !== "pending" && value.state !== "submitted")
  ) {
    throw new Error(
      "Invalid GitHub review response. Check the PR before retrying.",
    );
  }
  return { url: value.url, state: value.state };
};

export const loadComments = async (
  documentId: number,
): Promise<CommentsDocument> => {
  return toCommentsDocument(
    await commentRequest(
      previewClient.listComments({ documentId: BigInt(documentId) }),
      "load comments",
    ),
  );
};

export const createComment = async (
  startLine: number,
  body: string,
  endLine: number,
  documentId: number,
  expectedRevisionId?: bigint,
): Promise<Comment> => {
  return toComment(
    await commentRequest(
      previewClient.createComment({
        expectedRevisionId,
        documentId: BigInt(documentId),
        startLine,
        endLine,
        body,
      }),
      "create comment",
    ),
  );
};

export const createReply = async (
  commentId: number,
  body: string,
  documentId: number,
): Promise<Comment> => {
  return toComment(
    await commentRequest(
      previewClient.createReply({
        documentId: BigInt(documentId),
        commentId: BigInt(commentId),
        body,
      }),
      "create reply",
    ),
  );
};

export const updateReply = async (
  commentId: number,
  replyId: number,
  body: string,
  documentId: number,
): Promise<Comment> => {
  return toComment(
    await commentRequest(
      previewClient.updateReply({
        documentId: BigInt(documentId),
        commentId: BigInt(commentId),
        replyId: BigInt(replyId),
        body,
      }),
      "update reply",
    ),
  );
};

export const deleteReply = async (
  commentId: number,
  replyId: number,
  documentId: number,
): Promise<void> => {
  await commentRequest(
    previewClient.deleteReply({
      documentId: BigInt(documentId),
      commentId: BigInt(commentId),
      replyId: BigInt(replyId),
    }),
    "delete reply",
  );
};

export const updateComment = async (
  id: number,
  body: string,
  documentId: number,
): Promise<Comment> => {
  return toComment(
    await commentRequest(
      previewClient.updateComment({
        documentId: BigInt(documentId),
        commentId: BigInt(id),
        body,
      }),
      "update comment",
    ),
  );
};

export const resolveComment = async (
  id: number,
  documentId: number,
): Promise<Comment> => {
  return toComment(
    await commentRequest(
      previewClient.setCommentResolution({
        documentId: BigInt(documentId),
        commentId: BigInt(id),
        resolved: true,
      }),
      "resolve comment",
    ),
  );
};

export const reopenComment = async (
  id: number,
  documentId: number,
): Promise<Comment> => {
  return toComment(
    await commentRequest(
      previewClient.setCommentResolution({
        documentId: BigInt(documentId),
        commentId: BigInt(id),
        resolved: false,
      }),
      "reopen comment",
    ),
  );
};

export const deleteComment = async (
  id: number,
  documentId: number,
): Promise<void> => {
  await commentRequest(
    previewClient.deleteComment({
      documentId: BigInt(documentId),
      commentId: BigInt(id),
    }),
    "delete comment",
  );
};
