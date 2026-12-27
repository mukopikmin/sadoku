import {
  Badge,
  Box,
  Button,
  Card,
  Flex,
  Link,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useState } from "react";
import type { CommentActions } from "../../api/commentActions";
import type { Comment } from "../../models/comment";
import { CommentHeader } from "./CommentHeader";
import { CommentActionMenu } from "./CommentActionMenu";
import { CommentEditor } from "./CommentEditor";
import { CommentMarkdown } from "./CommentMarkdown";
import { CommentResolutionButton } from "./CommentResolutionButton";
import { CommentSourcePreview } from "./CommentSourcePreview";
import { ReplyComposer } from "./ReplyComposer";
import { ReplyContent, ReplyItem } from "./ReplyItem";
import { useCommentActionState } from "./useCommentActionState";

export type CommentItemProps = {
  actions?: CommentActions;
  collapseReplies?: boolean;
  comment: Comment;
  disabled?: boolean;
  lineLabel: string;
  onOpenDocument?: () => void;
  showSource?: boolean;
  showState?: boolean;
  variant?: "card" | "margin";
};

export const CommentItem = ({
  actions,
  collapseReplies = false,
  comment,
  disabled = false,
  lineLabel,
  onOpenDocument,
  showSource = false,
  showState = false,
  variant,
}: CommentItemProps) => {
  const inMargin = variant === "margin";
  const isBot = comment.author.type === "bot";
  const [repliesExpanded, setRepliesExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const {
    state: actionState,
    reportError,
    runAction,
  } = useCommentActionState();
  const isDisabled = disabled || actionState.status === "pending";
  const allowSuggestion = actions !== undefined && comment.state === "active";

  const content = (
    <>
      {showSource && <CommentSourcePreview comment={comment} />}
      <Box
        borderLeftColor={inMargin ? undefined : "accent"}
        borderLeftWidth={inMargin ? undefined : "3px"}
        className="comment-root-thread"
        pl="3"
        py="2"
      >
        <Stack gap="4" position="relative">
          <Stack gap="2">
            <CommentHeader isBot={isBot}>
              <Text color="fg.muted" fontSize="xs" fontWeight="normal">
                <span>#{comment.id}</span> ·{" "}
                {onOpenDocument ? (
                  <Link asChild variant="underline">
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={onOpenDocument}
                      aria-label={`Open comment ${comment.id} in document: ${lineLabel}`}
                    >
                      {lineLabel}
                    </button>
                  </Link>
                ) : (
                  <span>{lineLabel}</span>
                )}
              </Text>
            </CommentHeader>
            {showState && comment.state !== "active" && (
              <Flex align="center" gap="1.5" pr="8">
                {showState && comment.state === "resolved" && (
                  <Badge colorPalette="yellow" variant="outline">
                    Resolved
                  </Badge>
                )}
                {showState && comment.state === "stale" && (
                  <Badge colorPalette="yellow" variant="outline">
                    Stale
                  </Badge>
                )}
              </Flex>
            )}
            {actions && !isEditing && (
              <CommentActionMenu
                comment={comment}
                disabled={isDisabled}
                lineLabel={lineLabel}
                onDelete={actions.onDeleteComment}
                onExport={actions.onExportComment}
                onEdit={() => setIsEditing(true)}
                reportError={reportError}
                runAction={runAction}
              />
            )}
            {actions && isEditing ? (
              <CommentEditor
                body={comment.body}
                commentId={comment.id}
                disabled={isDisabled}
                onClose={() => setIsEditing(false)}
                onUpdate={actions.onUpdateComment}
                runAction={runAction}
              />
            ) : (
              <Box pr={actions ? "8" : undefined}>
                <CommentMarkdown
                  sourceText={comment.sourceText}
                  suggestionCommentId={allowSuggestion ? comment.id : undefined}
                >
                  {comment.body}
                </CommentMarkdown>
              </Box>
            )}
          </Stack>
          {collapseReplies && Boolean(comment.replies?.length) && (
            <Button
              type="button"
              size="xs"
              alignSelf="start"
              variant="ghost"
              aria-expanded={repliesExpanded}
              onClick={() => setRepliesExpanded((value) => !value)}
            >
              {comment.replies?.length}{" "}
              {comment.replies?.length === 1 ? "reply" : "replies"}
            </Button>
          )}
          {(!collapseReplies || repliesExpanded) &&
            (comment.replies ?? []).length > 0 && (
              <Stack gap="3">
                {comment.replies?.map((reply) =>
                  actions ? (
                    <ReplyItem
                      allowSuggestion={allowSuggestion}
                      commentId={comment.id}
                      disabled={isDisabled}
                      key={reply.id}
                      onDelete={actions.onDeleteReply}
                      onUpdate={actions.onUpdateReply}
                      reportError={reportError}
                      reply={reply}
                      sourceText={comment.sourceText}
                      runAction={runAction}
                    />
                  ) : (
                    <ReplyContent
                      key={reply.id}
                      reply={reply}
                      sourceText={comment.sourceText}
                    />
                  ),
                )}
              </Stack>
            )}
          {actions && (
            <ReplyComposer
              commentId={comment.id}
              disabled={isDisabled}
              onReply={actions.onReplyComment}
              runAction={runAction}
              showTrigger={!isEditing}
              trailingAction={
                <CommentResolutionButton
                  comment={comment}
                  disabled={isDisabled}
                  onReopen={actions.onReopenComment}
                  onResolve={actions.onResolveComment}
                  runAction={runAction}
                />
              }
            />
          )}
          {actionState.status === "error" && (
            <Text color="fg.error" fontSize="sm">
              {actionState.message}
            </Text>
          )}
        </Stack>
      </Box>
    </>
  );

  if (variant === "card") {
    return (
      <Card.Root as="article" size="sm">
        <Card.Body>{content}</Card.Body>
      </Card.Root>
    );
  }

  return <Box as="article">{content}</Box>;
};
