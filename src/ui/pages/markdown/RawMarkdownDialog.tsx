import { Box, CloseButton, Dialog, Portal } from "@chakra-ui/react";
import { useEffect, useMemo, useState } from "react";
import type { CommentRange } from "../../markdown/commentable/commentRanges";
import { formatRangeLabel } from "../../markdown/commentable/commentRendering";
import { shikiAdapter } from "../../markdown/shikiAdapter";

export const RawMarkdownDialog = ({
  markdown,
  onOpenChange,
  open,
  range,
  theme,
}: {
  markdown: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  range?: CommentRange;
  theme: "dark" | "default";
}) => {
  const [highlight, setHighlight] =
    useState<ReturnType<typeof shikiAdapter.getHighlighter>>();

  useEffect(() => {
    if (!open || highlight) return;

    let active = true;
    void shikiAdapter
      .loadContext?.()
      .then((context) => {
        if (active) setHighlight(() => shikiAdapter.getHighlighter(context));
      })
      .catch(() => {
        // Keep the source visible as plain text if Shiki is unavailable.
      });
    return () => {
      active = false;
    };
  }, [open, highlight]);

  const source = useMemo(
    () =>
      range
        ? markdown
            .split(/\r?\n/)
            .slice(range.startLine - 1, range.endLine)
            .join("\n")
        : "",
    [markdown, range],
  );
  // Chakra's CodeBlock.Root trims its input, including Markdown indentation.
  const highlighted = useMemo(() => {
    if (!source) return;
    return highlight?.({
      code: source,
      language: "markdown",
      meta: { colorScheme: theme === "dark" ? "dark" : "light" },
    });
  }, [highlight, source, theme]);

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
                {highlighted?.highlighted ? (
                  <code
                    dangerouslySetInnerHTML={{ __html: highlighted.code }}
                  />
                ) : (
                  <code>{source}</code>
                )}
              </Box>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
