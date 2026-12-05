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
import { Bot, UserRound } from "lucide-react";
import { useState } from "react";
import type { CommentActions } from "../../api/commentActions";
import type { Comment } from "../../models/comment";
import { CommentActionMenu } from "./CommentActionMenu";
import { CommentEditor } from "./CommentEditor";
import { CommentMarkdown } from "./CommentMarkdown";
import { CommentResolutionButton } from "./CommentResolutionButton";
import { CommentSourcePreview } from "./CommentSourcePreview";
import { ReplyComposer } from "./ReplyComposer";
import { ReplyItem } from "./ReplyItem";
import { useCommentActionState } from "./useCommentActionState";

export type CommentItemProps = {
  actions: CommentActions;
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
  comment,
  disabled = false,
  lineLabel,
  onOpenDocument,
  showSource = false,
  showState = false,
  variant,
}: CommentItemProps) => {
  const {
    onDeleteComment,
    onDeleteReply,
    onReopenComment,
    onReplyComment,
    onResolveComment,
    onUpdateComment,
    onUpdateReply,
  } = actions;
  const inMargin = variant === "margin";
  const AuthorIcon = comment.author.type === "bot" ? Bot : UserRound;
  const [repliesExpanded, setRepliesExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const {
    state: actionState,
    reportError,
    runAction,
  } = useCommentActionState();
  const isDisabled = disabled || actionState.status === "pending";

  const content = (
    <>
      {showSource && <CommentSourcePreview comment={comment} />}
      <Box
        borderLeftColor="accent"
        borderLeftWidth="3px"
        className="comment-root-thread"
        pl="3"
        py="2"
      >
        <Stack gap="4" position="relative">
          <Stack gap="2">
            {inMargin && (
              <Flex align="center" gap="2" pr="8" fontSize="xs">
                <AuthorIcon size={16} aria-hidden="true" />
                <Text fontWeight="semibold">
                  {comment.author.type === "bot" ? "Bot" : "Reviewer"}
                </Text>
                <Text asChild color="fg.muted">
                  <time dateTime={comment.createdAt}>
                    {new Date(comment.createdAt).toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </Text>
              </Flex>
            )}
            <Text color="fg.muted" fontSize="xs" fontWeight="normal" pr="8">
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
            {((!inMargin && comment.author.type === "bot") ||
              (showState && comment.state !== "active")) && (
              <Flex align="center" gap="1.5" pr="8">
                {!inMargin && comment.author.type === "bot" && (
                  <Badge colorPalette="purple" variant="subtle">
                    Bot
                  </Badge>
                )}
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
            {!isEditing && (
              <CommentActionMenu
                comment={comment}
                disabled={isDisabled}
                lineLabel={lineLabel}
                onDelete={onDeleteComment}
                onExport={actions.onExportComment}
                onEdit={() => setIsEditing(true)}
                reportError={reportError}
                runAction={runAction}
              />
            )}
            {isEditing ? (
              <CommentEditor
                body={comment.body}
                commentId={comment.id}
                disabled={isDisabled}
                onClose={() => setIsEditing(false)}
                onUpdate={onUpdateComment}
                runAction={runAction}
              />
            ) : (
              <Box pr="8">
                <CommentMarkdown sourceText={comment.sourceText}>
                  {comment.body}
                </CommentMarkdown>
              </Box>
            )}
          </Stack>
          {inMargin && Boolean(comment.replies?.length) && (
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
          {(!inMargin || repliesExpanded) &&
            (comment.replies ?? []).length > 0 && (
              <Stack gap="3">
                {(comment.replies ?? []).map((reply) => (
                  <ReplyItem
                    commentId={comment.id}
                    disabled={isDisabled}
                    key={reply.id}
                    onDelete={onDeleteReply}
                    onUpdate={onUpdateReply}
                    reportError={reportError}
                    reply={reply}
                    sourceText={comment.sourceText}
                    runAction={runAction}
                  />
                ))}
              </Stack>
            )}
          <ReplyComposer
            commentId={comment.id}
            disabled={isDisabled}
            onReply={onReplyComment}
            runAction={runAction}
            showTrigger={!isEditing}
            trailingAction={
              <CommentResolutionButton
                comment={comment}
                disabled={isDisabled}
                onReopen={onReopenComment}
                onResolve={onResolveComment}
                runAction={runAction}
              />
            }
          />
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
