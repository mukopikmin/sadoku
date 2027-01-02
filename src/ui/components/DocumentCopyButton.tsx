import { IconButton } from "@chakra-ui/react";
import { Copy } from "lucide-react";
import { useClipboard } from "../hooks/useClipboard";
import { toaster } from "./ui/toaster";
import { Tooltip } from "./ui/tooltip";

export const DocumentCopyButton = ({
  field,
  text,
  variant = "ghost",
}: {
  field: "title" | "body";
  text: string;
  variant?: "ghost" | "outline";
}) => {
  const label = `Copy ${field}`;
  const clipboard = useClipboard(text, {
    title: field === "title" ? "Title copied" : "Body copied",
    description: `The document ${field} was copied to the clipboard.`,
    onError: () =>
      toaster.create({
        closable: true,
        description: navigator.clipboard
          ? "Check your browser's clipboard permissions and try again."
          : "Clipboard access is unavailable on this page.",
        title: `Could not copy ${field}`,
        type: "error",
      }),
  });

  return (
    <Tooltip content={label}>
      <IconButton
        aria-label={label}
        disabled={text.length === 0}
        flexShrink="0"
        onClick={() => void clipboard.copy()}
        size="sm"
        type="button"
        variant={variant}
      >
        <Copy aria-hidden="true" />
      </IconButton>
    </Tooltip>
  );
};
