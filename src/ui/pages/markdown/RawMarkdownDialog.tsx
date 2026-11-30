import {
  Box,
  CloseButton,
  Dialog,
  Flex,
  IconButton,
  Portal,
} from "@chakra-ui/react";
import { Copy } from "lucide-react";
import { toaster } from "../../components/ui/toaster";
import { Tooltip } from "../../components/ui/tooltip";
import { useClipboard } from "../../hooks/useClipboard";
import type { CommentRange } from "../../markdown/commentable/commentRanges";
import { formatRangeLabel } from "../../markdown/commentable/commentRendering";

export const RawMarkdownDialog = ({
  markdown,
  onOpenChange,
  open,
  range,
}: {
  markdown: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  range?: CommentRange;
}) => {
  // The capture group puts line text and its original separator in alternating entries.
  const source = range
    ? markdown
        .split(/(\r\n|\n|\r)/)
        .slice(2 * (range.startLine - 1), 2 * range.endLine - 1)
        .join("")
    : "";
  const clipboard = useClipboard(source, {
    title: "Raw Markdown copied",
    description: "The selected source was copied to the clipboard.",
    onError: () =>
      toaster.create({
        closable: true,
        description:
          "Check your browser's clipboard permissions and try again.",
        title: "Could not copy raw Markdown",
        type: "error",
      }),
  });

  return (
    <Dialog.Root
      onOpenChange={({ open }) => onOpenChange(open)}
      open={open}
      size="lg"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>
                Raw Markdown{range ? ` — ${formatRangeLabel(range)}` : ""}
              </Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton aria-label="Close" size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body>
              <Flex
                align="start"
                aria-label="Markdown source"
                bg="code.bg"
                borderRadius="md"
                gap="2"
                p="2"
                role="group"
              >
                <Box
                  as="pre"
                  className="markdown-code-block"
                  color="code.fg"
                  flex="1"
                  maxH="60vh"
                  minW="0"
                  overflow="auto"
                  p="2"
                  pe="0"
                >
                  <code>{source}</code>
                </Box>
                <Tooltip content="Copy Markdown">
                  <IconButton
                    aria-label="Copy Markdown"
                    flexShrink="0"
                    loading={clipboard.state.status === "pending"}
                    onClick={clipboard.copy}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    <Copy aria-hidden="true" />
                  </IconButton>
                </Tooltip>
              </Flex>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
