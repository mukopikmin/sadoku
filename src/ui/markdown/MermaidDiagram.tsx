import { Box } from "@chakra-ui/react";
import { useContext, useRef } from "react";
import { MarkdownThemeContext } from "./MarkdownThemeContext";
import { MediaZoomDialog } from "./MediaZoomDialog";

export const MermaidDiagram = ({ source }: { source: string }) => {
  const theme = useContext(MarkdownThemeContext);
  const sourceRef = useRef<HTMLPreElement>(null);

  return (
    <Box className="mermaid-container" py="2">
      <Box position="relative">
        <pre className="mermaid" key={theme} ref={sourceRef}>
          {source}
        </pre>
        <MediaZoomDialog
          getSource={() => sourceRef.current?.querySelector("svg")}
          kind="Mermaid diagram"
          overlay
        />
      </Box>
    </Box>
  );
};
