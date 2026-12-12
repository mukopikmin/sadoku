import {
  Box,
  Button,
  Checkbox,
  Flex,
  Link,
  Stack,
  Text,
} from "@chakra-ui/react";
import { Check, GitPullRequest, RotateCcw, Trash2 } from "lucide-react";
import { type ReactNode } from "react";
import type { CommentActions } from "../../api/commentActions";
import { CommentItem } from "../../components/comments/CommentItem";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { DocumentCommentProgress } from "../../components/DocumentCommentProgress";
import type { Comment } from "../../models/comment";
import { useCommentActions, useCommentsQuery } from "../../hooks/useComments";
import { useCommentBulkActions } from "./useCommentBulkActions";
import { type CommentFilter } from "./useCommentFilter";
import { useCommentList } from "./useCommentList";

export type GitHubReviewTarget = {
  pullRequestUrl: string;
  relativePath: string;
};

export type CommentListProps = {
  actions: CommentActions;
  comments: Comment[];
  githubHeadSha?: string;
  githubReviewTarget?: GitHubReviewTarget;
  onOpenComment?: (commentId: number) => void;
};

const formatRange = (line: number, endLine = line): string =>
  line === endLine ? `Line ${line}` : `Lines ${line}-${endLine}`;

const formatOriginalRange = (comment: Comment): string =>
  formatRange(comment.originalStartLine, comment.originalEndLine);

const formatLineLabel = (comment: Comment): string => {
  const current = formatRange(comment.startLine, comment.endLine);
  const original = formatOriginalRange(comment);
  if (comment.state === "stale") return `Originally ${original.toLowerCase()}`;
  if (
    comment.originalStartLine !== comment.startLine ||
    comment.originalEndLine !== comment.endLine
  ) {
    return `${current} (originally ${original.toLowerCase()})`;
  }
  return current;
};

const GitHubExportResults = ({
  saved,
  failed,
}: Extract<
  ReturnType<typeof useCommentBulkActions>["state"],
  { status: "exported" }
>) => {
  const pending = saved.filter(({ result }) => result.state === "pending");
  const submitted = saved.filter(({ result }) => result.state === "submitted");

  return (
    <Stack as="section" aria-label="GitHub review save results" gap="2">
      <Text role="status" fontSize="sm">
        {pending.length} saved to pending review · {submitted.length} already
        submitted · {failed.length} failed
      </Text>
      {pending.length > 0 && (
        <Link
          href={pending[0].result.url}
          target="_blank"
          rel="noopener noreferrer"
          fontSize="sm"
        >
          View pending GitHub review
        </Link>
      )}
      {submitted.map(({ comment, result }) => (
        <Link
          key={comment.id}
          href={result.url}
          target="_blank"
          rel="noopener noreferrer"
          fontSize="sm"
        >
          {formatLineLabel(comment)} · View submitted comment
        </Link>
      ))}
      {failed.map(({ comment, message }) => (
        <Text key={comment.id} color="fg.error" fontSize="sm">
          {formatLineLabel(comment)} · {comment.body} — {message}
        </Text>
      ))}
    </Stack>
  );
};

type CommentSectionProps = {
  actions: CommentActions;
  children: ReactNode;
  comments: Comment[];
  onOpenComment?: (commentId: number) => void;
  bulk: ReturnType<typeof useCommentBulkActions>;
  emptyText: string;
};

const CommentSection = ({
  actions,
  children,
  comments,
  bulk,
  emptyText,
  onOpenComment,
}: CommentSectionProps) => (
  <Box as="section">
    {children}
    {comments.length === 0 ? (
      <Text color="fg.muted">{emptyText}</Text>
    ) : (
      <Stack gap="3">
        {comments.map((comment) => (
          <Flex align="start" gap="3" key={comment.id}>
            <Checkbox.Root
              checked={bulk.selectedIds.includes(comment.id)}
              disabled={bulk.isPending}
              mt="3"
              onCheckedChange={() => bulk.toggle(comment.id)}
            >
              <Checkbox.HiddenInput
                aria-label={`Select comment ${comment.id}: ${formatLineLabel(
                  comment,
                )}`}
              />
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
            </Checkbox.Root>
            <Box flex="1" minW="0">
              <CommentItem
                actions={actions}
                variant="card"
                comment={comment}
                disabled={bulk.isPending}
                lineLabel={formatLineLabel(comment)}
                onOpenDocument={
                  onOpenComment &&
                  comment.state !== "stale" &&
                  comment.currentSource?.state === "available"
                    ? () => onOpenComment(comment.id)
                    : undefined
                }
                showSource
                showState
              />
            </Box>
          </Flex>
        ))}
      </Stack>
    )}
  </Box>
);

export const CommentList = ({
  actions,
  comments,
  githubHeadSha,
  githubReviewTarget,
  onOpenComment,
}: CommentListProps) => {
  const list = useCommentList(comments, actions, githubHeadSha);
  const { commentFilter, bulk, selectFilter } = list;
  const exportPreview =
    list.confirmation?.operation === "export" ? list.confirmation : undefined;
  const exportCount = exportPreview?.comments.length ?? 0;

  return (
    <Stack gap="4">
      <DocumentCommentProgress
        total={commentFilter.totalCount}
        resolved={
          comments.filter((comment) => comment.state === "resolved").length
        }
      />
      <Stack gap="2">
        <Flex aria-label="Comment filters" role="group" gap="4" wrap="wrap">
          {(Object.keys(commentFilter.filters) as CommentFilter[]).map(
            (filter) => (
              <Checkbox.Root
                key={filter}
                checked={commentFilter.selectedFilters.includes(filter)}
                disabled={bulk.isPending || list.confirmation !== null}
                onCheckedChange={() => selectFilter(filter)}
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                <Checkbox.Label>
                  {commentFilter.filters[filter].label}
                </Checkbox.Label>
              </Checkbox.Root>
            ),
          )}
        </Flex>
        <Text color="fg.muted" fontSize="sm" aria-live="polite">
          Showing {commentFilter.visibleComments.length} of{" "}
          {commentFilter.totalCount} comments
        </Text>
      </Stack>
      <CommentSection
        actions={actions}
        bulk={bulk}
        comments={commentFilter.visibleComments}
        emptyText={commentFilter.emptyText}
        onOpenComment={onOpenComment}
      >
        {commentFilter.visibleComments.length > 0 && (
          <Flex
            align="center"
            aria-label="Bulk comment actions"
            gap="3"
            mb="4"
            role="group"
            wrap="wrap"
          >
            <Checkbox.Root
              checked={
                bulk.selectedIds.length === commentFilter.visibleComments.length
                  ? true
                  : bulk.selectedIds.length > 0
                    ? "indeterminate"
                    : false
              }
              disabled={bulk.isPending}
              onCheckedChange={bulk.toggleAll}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Checkbox.Label>Select all</Checkbox.Label>
            </Checkbox.Root>
            <Text role="status" color="fg.muted" fontSize="sm">
              {bulk.selectedIds.length} selected
            </Text>
            {(["resolve", "reopen"] as const)
              .filter((operation) =>
                operation === "resolve"
                  ? commentFilter.selectedFilters.some(
                      (filter) => filter !== "resolved",
                    )
                  : commentFilter.selectedFilters.includes("resolved"),
              )
              .map((operation) => (
                <Button
                  key={operation}
                  colorPalette={operation === "resolve" ? "green" : "gray"}
                  disabled={
                    bulk.isPending ||
                    !(operation === "resolve"
                      ? list.canResolve
                      : list.canReopen)
                  }
                  loading={
                    bulk.state.status === "pending" &&
                    bulk.state.operation === operation
                  }
                  loadingText={
                    operation === "resolve" ? "Resolving…" : "Reopening…"
                  }
                  onClick={() => void bulk.run(operation)}
                  size="sm"
                  variant="outline"
                >
                  {operation === "resolve" ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <RotateCcw aria-hidden="true" />
                  )}
                  {operation === "resolve" ? "Resolve" : "Reopen"}
                </Button>
              ))}
            {actions.onExportComment && (
              <Button
                disabled={
                  bulk.isPending || bulk.exportableComments.length === 0
                }
                onClick={() => list.setConfirmation("export")}
                size="sm"
                variant="outline"
              >
                <GitPullRequest aria-hidden="true" />
                Save to GitHub review
              </Button>
            )}
            <Button
              colorPalette="red"
              disabled={bulk.isPending || bulk.selectedIds.length === 0}
              onClick={() => list.setConfirmation("delete")}
              size="sm"
              variant="outline"
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          </Flex>
        )}
        {bulk.state.status === "error" && (
          <Text role="alert" color="fg.error" mb="4">
            {bulk.state.message}
          </Text>
        )}
        {bulk.state.status === "exported" && (
          <Box mb="4">
            <GitHubExportResults {...bulk.state} />
          </Box>
        )}
      </CommentSection>
      <ConfirmDialog
        confirmColorPalette="red"
        confirmLabel="Delete"
        isPending={bulk.isPending}
        onConfirm={list.confirm}
        onOpenChange={(open) => list.setConfirmation(open ? "delete" : null)}
        open={list.confirmation?.operation === "delete"}
        title="Delete selected comments?"
      >
        Delete {bulk.selectedIds.length} selected comments and their replies?
        This action cannot be undone.
      </ConfirmDialog>
      <ConfirmDialog
        confirmDisabled={list.exportChanged}
        confirmLabel={`Save ${exportCount} ${exportCount === 1 ? "comment" : "comments"}`}
        details={
          <Stack gap="3">
            {githubReviewTarget && (
              <Text fontSize="sm" overflowWrap="anywhere">
                <Link
                  href={githubReviewTarget.pullRequestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {githubReviewTarget.pullRequestUrl}
                </Link>
                {" · "}
                {githubReviewTarget.relativePath}
              </Text>
            )}
            {list.exportChanged && !bulk.isPending && (
              <Text role="alert" color="fg.error" fontSize="sm">
                The PR revision or selected comments changed. Close this preview
                and review the latest selection before saving.
              </Text>
            )}
            {exportPreview && exportPreview.skippedCount > 0 && (
              <Text color="fg.muted" fontSize="sm">
                Skipping {exportPreview.skippedCount} selected. Only active
                human parent comments can be saved.
              </Text>
            )}
            <Stack as="ul" gap="3" listStyle="none">
              {exportPreview?.comments.map((comment) => (
                <Box as="li" key={comment.id}>
                  <Text textStyle="label">{formatLineLabel(comment)}</Text>
                  <Text
                    fontSize="sm"
                    whiteSpace="pre-wrap"
                    overflowWrap="anywhere"
                  >
                    {comment.body}
                  </Text>
                </Box>
              ))}
            </Stack>
          </Stack>
        }
        isPending={bulk.isPending}
        onConfirm={list.confirm}
        onOpenChange={(open) => list.setConfirmation(open ? "export" : null)}
        open={exportPreview !== undefined}
        title="Save comments to GitHub review?"
      >
        Save to the pending review for this PR. Submit the review on GitHub when
        ready.
      </ConfirmDialog>
    </Stack>
  );
};

export const CommentListPage = ({
  documentId,
  documentDeleted = false,
  githubReviewTarget,
  onOpenComment,
}: {
  documentId: number;
  documentDeleted?: boolean;
  githubReviewTarget?: GitHubReviewTarget;
  onOpenComment?: (commentId: number) => void;
}) => {
  const commentsQuery = useCommentsQuery(documentId);
  const actions = useCommentActions(documentId);
  if (!commentsQuery.data) return null;
  return (
    <CommentList
      key={documentId}
      actions={
        documentDeleted ? { ...actions, onExportComment: undefined } : actions
      }
      githubHeadSha={commentsQuery.data.githubHeadSha}
      githubReviewTarget={githubReviewTarget}
      onOpenComment={onOpenComment}
      comments={
        documentDeleted
          ? commentsQuery.data.comments.map((comment) => ({
              ...comment,
              currentSource: { state: "deleted" as const },
            }))
          : commentsQuery.data.comments
      }
    />
  );
};
