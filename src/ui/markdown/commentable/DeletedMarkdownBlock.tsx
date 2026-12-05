import { ReadOnlyMarkdownPreview } from "../../pages/markdown/ReadOnlyMarkdownPreview";
import { DocumentDiffBlock } from "../DocumentDiffBlock";
export const DeletedMarkdownBlock = ({
  markdown,
  previousStartLine,
  previousEndLine,
  documentPath,
  showHtmlComments,
  theme,
}: {
  markdown: string;
  previousStartLine: number;
  previousEndLine: number;
  documentPath?: string;
  showHtmlComments: boolean;
  theme: "dark" | "default";
}) => {
  return (
    <DocumentDiffBlock
      kind="deletion"
      previousRange={{ startLine: previousStartLine, endLine: previousEndLine }}
    >
      <ReadOnlyMarkdownPreview
        markdown={markdown}
        documentPath={documentPath}
        showHtmlComments={showHtmlComments}
        theme={theme}
      />
    </DocumentDiffBlock>
  );
};
