import { Box, Button, CloseButton, Dialog, Portal } from "@chakra-ui/react";
import { Copy } from "lucide-react";
import { toaster } from "../../components/ui/toaster";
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
              <Box
                as="pre"
                bg="code.bg"
                borderRadius="md"
                className="markdown-code-block"
                color="code.fg"
                maxH="60vh"
                overflow="auto"
                p="4"
              >
                <code>{source}</code>
              </Box>
            </Dialog.Body>
            <Dialog.Footer>
              <Button
                loading={clipboard.state.status === "pending"}
                loadingText="Copy Markdown"
                onClick={clipboard.copy}
                size="sm"
                type="button"
                variant="outline"
              >
                <Copy aria-hidden="true" />
                Copy Markdown
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
