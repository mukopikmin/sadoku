import { Stack } from "@chakra-ui/react";
import type { ReactNode } from "react";
import type { CommentRange } from "./commentable/commentRanges";

export const DocumentDiffBlock = ({
  children,
  kind,
  previousRange,
}: {
  children: ReactNode;
  kind: "addition" | "deletion";
  previousRange?: CommentRange;
}) => (
  <Stack
    className={`document-diff-${kind}`}
    data-revision-kind={kind}
    data-previous-source-line={previousRange?.startLine}
    data-previous-source-end-line={previousRange?.endLine}
    role="group"
    aria-label={kind === "addition" ? "Added content" : "Removed content"}
    bg={`highlight.${kind}.bg`}
    borderRadius="md"
    gap="2"
    px="var(--document-diff-inline-padding)"
    py="2"
    position="relative"
    css={{
      "--document-diff-inline-padding": "var(--chakra-spacing-3)",
      [`.document-diff-${kind} + &`]: {
        borderTopRadius: 0,
      },
      [`&:has(+ .document-diff-${kind})`]: {
        borderBottomRadius: 0,
        _after: {
          content: '""',
          position: "absolute",
          insetBlockStart: "100%",
          insetInline: 0,
          blockSize: "var(--markdown-block-gap)",
          backgroundColor: "inherit",
          pointerEvents: "none",
        },
      },
    }}
  >
    {children}
  </Stack>
);
