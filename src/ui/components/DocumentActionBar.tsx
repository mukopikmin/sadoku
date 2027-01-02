import {
  ActionBar,
  Box,
  Group,
  Icon,
  IconButton,
  Portal,
  useElementRect,
} from "@chakra-ui/react";
import { TableOfContents } from "../pages/markdown/TableOfContents";
import { useCallback } from "react";
import { ArrowDown, ArrowUp, FileDiff, MessagesSquare } from "lucide-react";
import type { CommentNavigation } from "../hooks/useCommentNavigation";
import type { useDocumentDiff } from "../hooks/useDocumentDiff";
import { Tooltip } from "./ui/tooltip";

type DocumentActionBarProps = {
  commentNavigation?: CommentNavigation;
  diff: ReturnType<typeof useDocumentDiff>;
  markdown: string;
};

export const DocumentActionBar = ({
  commentNavigation,
  diff,
  markdown,
}: DocumentActionBarProps) => {
  const { ref, rect } = useElementRect();
  const contentRef = useCallback(
    (node: HTMLDivElement | null) => {
      ref.current = node;
    },
    [ref],
  );
  const diffOn = diff.state.status === "on";
  const diffUnavailable = diff.state.status === "unavailable";
  const noComparison = "No previous comparison is available";

  return (
    <ActionBar.Root open>
      <Box
        aria-hidden="true"
        data-testid="action-bar-spacer"
        h={`${rect?.height ?? 0}px`}
        mb="env(safe-area-inset-bottom, 0px)"
      />
      <Portal>
        <ActionBar.Positioner>
          <ActionBar.Content
            ref={contentRef}
            aria-label="Document actions"
            maxW="calc(100vw - 2rem)"
            flexWrap="wrap"
            // The stable root scrollbar gutter already prevents shifts when dialogs open.
            translate="none"
          >
            <TableOfContents markdown={markdown} />
            {commentNavigation && commentNavigation.count > 0 && (
              <Group attached role="group" aria-label="Comment navigation">
                <Tooltip content="Previous comment location">
                  <IconButton
                    aria-label="Previous comment location"
                    data-group-item=""
                    data-first=""
                    disabled={!commentNavigation.previous}
                    onClick={() => commentNavigation.previous?.()}
                    size="sm"
                    variant="outline"
                  >
                    <ArrowUp aria-hidden="true" />
                  </IconButton>
                </Tooltip>
                <Tooltip content="Comments">
                  <Box
                    as="span"
                    role="img"
                    aria-label="Comments"
                    data-group-item=""
                    data-between=""
                    aria-description={
                      commentNavigation.position === null
                        ? `${commentNavigation.count} comment locations`
                        : `Comment location ${commentNavigation.position} of ${commentNavigation.count}`
                    }
                    alignSelf="stretch"
                    display="inline-flex"
                    alignItems="center"
                    borderWidth="1px"
                    borderColor="border"
                    px="2"
                  >
                    <Icon as={MessagesSquare} size="sm" aria-hidden="true" />
                  </Box>
                </Tooltip>
                <Tooltip content="Next comment location">
                  <IconButton
                    aria-label="Next comment location"
                    data-group-item=""
                    data-last=""
                    disabled={!commentNavigation.next}
                    onClick={() => commentNavigation.next?.()}
                    size="sm"
                    variant="outline"
                  >
                    <ArrowDown aria-hidden="true" />
                  </IconButton>
                </Tooltip>
              </Group>
            )}
            <Tooltip
              content={
                diffUnavailable
                  ? noComparison
                  : "Show changes since previous saved snapshot"
              }
            >
              <Box as="span" display="inline-flex">
                <IconButton
                  aria-label="Changes since previous snapshot"
                  aria-description={diffUnavailable ? noComparison : undefined}
                  aria-pressed={diffOn}
                  disabled={diffUnavailable}
                  onClick={diff.onToggle}
                  size="sm"
                  variant={diffOn ? "solid" : "outline"}
                >
                  <FileDiff aria-hidden="true" />
                </IconButton>
              </Box>
            </Tooltip>
          </ActionBar.Content>
        </ActionBar.Positioner>
      </Portal>
    </ActionBar.Root>
  );
};
