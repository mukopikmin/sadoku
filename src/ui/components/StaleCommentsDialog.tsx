import {
  Badge,
  Box,
  Button,
  CloseButton,
  Dialog,
  Portal,
  Stack,
  Text,
} from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";
import { useRef } from "react";
import { formatCommentLineLabel, type StaleComment } from "../models/comment";
import { CommentItem } from "./comments/CommentItem";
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
                    <Box as="li" key={comment.id} minW="0">
                      <CommentItem
                        comment={comment}
                        lineLabel={formatCommentLineLabel(comment)}
                        showSource
                        showState
                        variant="card"
                      />
                    </Box>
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
