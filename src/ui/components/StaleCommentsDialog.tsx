import {
  Badge,
  Box,
  Button,
  Card,
  CloseButton,
  Dialog,
  Flex,
  Portal,
  Stack,
  Text,
} from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";
import { useRef } from "react";
import { formatCommentLineLabel, type StaleComment } from "../models/comment";
import { CommentMarkdown } from "./comments/CommentMarkdown";
import { CommentSourcePreview } from "./comments/CommentSourcePreview";
import { Tooltip } from "./ui/tooltip";

export const StaleCommentsDialog = ({
  comments,
}: {
  comments: StaleComment[];
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root
      initialFocusEl={() => contentRef.current}
      lazyMount
      unmountOnExit
      placement="center"
      scrollBehavior="inside"
      size="lg"
    >
      <Tooltip content="Stale comments">
        <Box as="span" display="inline-flex">
          <Dialog.Trigger asChild>
            <Button
              aria-label={`Stale comments (${comments.length})`}
              px={comments.length === 0 ? "0" : undefined}
              size="sm"
              type="button"
              variant="outline"
            >
              <TriangleAlert aria-hidden="true" />
              {comments.length > 0 && (
                <Badge
                  aria-hidden="true"
                  colorPalette="yellow"
                  size="sm"
                  variant="subtle"
                >
                  {comments.length}
                </Badge>
              )}
            </Button>
          </Dialog.Trigger>
        </Box>
      </Tooltip>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content ref={contentRef}>
            <Dialog.Header>
              <Dialog.Title>Stale comments</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              {comments.length === 0 ? (
                <Text color="fg.muted">No stale comments.</Text>
              ) : (
                <Stack as="ul" role="list" gap="3" listStyleType="none">
                  {comments.map((comment) => (
                    <Card.Root
                      as="li"
                      key={comment.id}
                      size="sm"
                      overflowWrap="anywhere"
                    >
                      <Card.Body gap="3">
                        <Flex align="center" gap="2" wrap="wrap">
                          <Text color="fg.muted" fontSize="sm">
                            #{comment.id} · {formatCommentLineLabel(comment)}
                          </Text>
                          {comment.author.type === "bot" && (
                            <Badge colorPalette="purple" variant="subtle">
                              Bot
                            </Badge>
                          )}
                        </Flex>
                        <CommentSourcePreview comment={comment} />
                        <CommentMarkdown sourceText={comment.sourceText}>
                          {comment.body}
                        </CommentMarkdown>
                        {comment.replies?.map((reply) => (
                          <Stack
                            key={reply.id}
                            as="article"
                            aria-label="Reply"
                            borderStartWidth="2px"
                            ps="3"
                            gap="1"
                          >
                            {reply.author.type === "bot" && (
                              <Badge
                                alignSelf="start"
                                colorPalette="purple"
                                variant="subtle"
                              >
                                Bot
                              </Badge>
                            )}
                            <CommentMarkdown sourceText={comment.sourceText}>
                              {reply.body}
                            </CommentMarkdown>
                          </Stack>
                        ))}
                      </Card.Body>
                    </Card.Root>
                  ))}
                </Stack>
              )}
            </Dialog.Body>
            <Dialog.CloseTrigger asChild>
              <CloseButton aria-label="Close stale comments" size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
