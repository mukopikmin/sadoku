import {
  Box,
  Button,
  Flex,
  IconButton,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { FilePenLine } from "lucide-react";
import { submitCommentOnShortcut } from "../../components/comments/commentShortcuts";
import { Tooltip } from "../../components/ui/tooltip";
import {
  formatRangeLabel,
  useCommentRenderingContext,
} from "./commentRendering";
import type { CommentRange } from "./commentRanges";
import { useCommentComposer } from "./useCommentComposer";

export const MarginCommentForm = ({
  range,
  anchorLine,
}: {
  range: CommentRange;
  anchorLine: number;
}) => {
  const { actions, onCloseCommentForm } = useCommentRenderingContext();
  const composer = useCommentComposer({
    actions,
    sourceRange: { startLine: anchorLine, endLine: anchorLine },
    activeRange: range,
    onCloseCommentForm,
  });
  const { state, pendingRange, textareaRef } = composer;
  const isSaving = state.status === "saving";
  const draft = state.draft;
  return (
    <>
      <Box
        borderLeftColor="accent"
        borderLeftWidth="3px"
        mb="1.5"
        pb="0.5"
        pl="3"
        pt="2"
      >
        <Flex align="center" justify="space-between" gap="2" mb="1">
          <Text color="fg.muted" fontSize="xs" fontWeight="semibold">
            Commenting on {formatRangeLabel(pendingRange)}.
          </Text>
          <Tooltip content="Suggest edit">
            <IconButton
              aria-label="Suggest edit"
              disabled={isSaving}
              onClick={composer.insertSuggestion}
              size="xs"
              type="button"
              variant="ghost"
            >
              <FilePenLine aria-hidden="true" />
            </IconButton>
          </Tooltip>
        </Flex>
        <Textarea
          aria-label="Comment body"
          autoFocus
          fontSize="comment"
          minH="90px"
          onChange={(event) => composer.change(event.target.value)}
          onKeyDown={(event) =>
            submitCommentOnShortcut(event, () => {
              void composer.create();
            })
          }
          placeholder="Write a GitHub PR comment..."
          ref={textareaRef}
          value={draft}
        />
        <Flex wrap="wrap" gap="2">
          <Button
            size="xs"
            variant="outline"
            disabled={isSaving || draft.trim() === ""}
            onClick={composer.create}
            type="button"
          >
            Add comment
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={isSaving}
            onClick={onCloseCommentForm}
            type="button"
          >
            Cancel
          </Button>
        </Flex>
      </Box>
      {state.status === "error" && (
        <Text role="alert" color="fg.error">
          {state.message}
        </Text>
      )}
    </>
  );
};
