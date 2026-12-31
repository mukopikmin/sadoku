export type CommentAuthor = {
  type: "human" | "bot";
};

export type GitHubCommentExport = {
  url: string;
  state: "pending" | "submitted";
};

export type CommentReply = {
  author: CommentAuthor;
  body: string;
  createdAt: string;
  id: number;
  reviewRequested?: boolean;
  updatedAt: string;
};

export type CommentSource =
  | { state: "available"; text: string }
  | { state: "deleted" | "unavailable" };

type CommentBase = {
  currentSource?: CommentSource;
  author: CommentAuthor;
  body: string;
  createdAt: string;
  endLine: number;
  id: number;
  originalEndLine: number;
  originalStartLine: number;
  replies?: CommentReply[];
  sourceHash?: string;
  sourceText?: string;
  startLine: number;
  updatedAt: string;
};

export type ActiveComment = CommentBase & {
  state: "active";
};

export type StaleComment = CommentBase & {
  state: "stale";
};

export type ResolvedComment = CommentBase & {
  resolvedAt?: string;
  resolvedBy?: CommentAuthor;
  state: "resolved";
};

export type Comment = ActiveComment | StaleComment | ResolvedComment;

export const canExportCommentToGitHub = (comment: Comment): boolean =>
  comment.state === "active" && comment.author.type === "human";

export type UnresolvedComment = ActiveComment | StaleComment;

export type CommentProgress = { total: number; resolved: number };

export const isUnresolvedComment = (
  comment: Comment,
): comment is UnresolvedComment => comment.state !== "resolved";

const formatRange = (start: number, end: number): string =>
  start === end ? `Line ${start}` : `Lines ${start}-${end}`;

export const formatCommentLineLabel = (comment: Comment): string => {
  const original = formatRange(
    comment.originalStartLine,
    comment.originalEndLine,
  );
  if (comment.state === "stale") return `Originally ${original.toLowerCase()}`;
  const current = formatRange(comment.startLine, comment.endLine);
  return current === original
    ? current
    : `${current} (originally ${original.toLowerCase()})`;
};

export type CommentsDocument = {
  githubHeadSha?: string;
  comments: Comment[];
  filePath: string;
};
