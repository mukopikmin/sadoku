import { Box } from "@chakra-ui/react";
import { createContext, useContext } from "react";
import { documentImageUrl } from "../../api/document";
import type { MarkdownComponentProps } from "../rendererTypes";

export const LocalDocumentImageContext = createContext<number | undefined>(
  undefined,
);

export const MarkdownImage = ({
  node: _node,
  ...props
}: MarkdownComponentProps<"img">) => (
  <Box as="img" maxW="100%" h="auto" {...props} />
);

export const DocumentMarkdownImage = ({
  src,
  ...props
}: MarkdownComponentProps<"img">) => {
  const documentId = useContext(LocalDocumentImageContext);
  const relative = src && !/^(?:[/\\?#]|[a-z][a-z\d+.-]*:)/i.test(src);
  return (
    <MarkdownImage
      {...props}
      src={
        documentId !== undefined && relative
          ? documentImageUrl(documentId, src)
          : src
      }
    />
  );
};
