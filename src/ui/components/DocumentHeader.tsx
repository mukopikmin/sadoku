import { Badge, Button, Flex, IconButton, Stack } from "@chakra-ui/react";
import { type ReactNode, type RefObject } from "react";
import { Brain, FileText, History, Pencil, Tag } from "lucide-react";
import type { StaleComment } from "../models/comment";
import type { DocumentTag } from "../models/document";
import { DocumentCopyButton } from "./DocumentCopyButton";
import { DocumentSyncHistory } from "./DocumentSyncHistory";
import { StaleCommentsDialog } from "./StaleCommentsDialog";
import { TagLabel } from "./ui/TagLabel";
import { Tooltip } from "./ui/tooltip";
import { DocumentTitle } from "./DocumentTitle";

export const DocumentHeader = ({
  documentId,
  headerRef,
  markdown,
  memoryCount,
  onOpenInstructions,
  onOpenMemories,
  onOpenRevisions,
  onOpenTags,
  staleComments,
  tags,
  trailingAction,
  title,
}: {
  documentId: number;
  headerRef?: RefObject<HTMLDivElement | null>;
  markdown: string;
  memoryCount: number;
  onOpenInstructions: () => void;
  onOpenMemories: () => void;
  onOpenRevisions: () => void;
  onOpenTags: () => void;
  staleComments: StaleComment[];
  tags: DocumentTag[];
  trailingAction?: ReactNode;
  title?: string;
}) => {
  return (
    <Stack
      as="section"
      aria-label="Document header"
      ref={headerRef}
      mb="6"
      gap="3"
    >
      <Stack role="group" aria-label="Document title actions" gap="3">
        <DocumentTitle key={documentId} documentId={documentId} title={title} />
        <Flex justify="space-between" align="center" gap="3" wrap="wrap">
          <Flex align="center" gap="3" wrap="wrap" minW="0">
            <Flex
              role="group"
              aria-label="Document tags"
              align="center"
              gap="2"
              wrap="wrap"
            >
              {tags.map((tag) => (
                <TagLabel
                  key={tag.id}
                  backgroundColor={tag.backgroundColor}
                  name={tag.name}
                />
              ))}
              {tags.length > 0 ? (
                <Tooltip content="Edit tags">
                  <IconButton
                    aria-label="Edit tags"
                    onClick={onOpenTags}
                    size="sm"
                    variant="ghost"
                  >
                    <Pencil aria-hidden="true" />
                  </IconButton>
                </Tooltip>
              ) : (
                <Button onClick={onOpenTags} size="sm" variant="ghost">
                  <Tag aria-hidden="true" />
                  Add tags
                </Button>
              )}
            </Flex>
            <Flex
              role="group"
              aria-label="Document tools"
              align="center"
              gap="2"
              wrap="wrap"
            >
              <DocumentCopyButton
                field="body"
                text={markdown}
                variant="outline"
              />
              <Tooltip content="Instructions">
                <IconButton
                  aria-label="Instructions"
                  onClick={onOpenInstructions}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <FileText aria-hidden="true" />
                </IconButton>
              </Tooltip>
              <Tooltip content="Memories">
                <Button
                  aria-label="Memories"
                  onClick={onOpenMemories}
                  px={memoryCount === 0 ? "0" : undefined}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <Brain aria-hidden="true" />
                  {memoryCount > 0 && (
                    <Badge aria-hidden="true" size="sm" variant="solid">
                      {memoryCount}
                    </Badge>
                  )}
                </Button>
              </Tooltip>
              <Tooltip content="Revisions">
                <IconButton
                  aria-label="Revisions"
                  onClick={onOpenRevisions}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <History aria-hidden="true" />
                </IconButton>
              </Tooltip>
              <DocumentSyncHistory
                key={`sync-${documentId}`}
                documentId={documentId}
              />
              <StaleCommentsDialog
                key={`stale-${documentId}`}
                comments={staleComments}
                documentId={documentId}
              />
            </Flex>
          </Flex>
          {trailingAction}
        </Flex>
      </Stack>
    </Stack>
  );
};
