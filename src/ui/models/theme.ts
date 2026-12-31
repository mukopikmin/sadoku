export type ThemeMode = "dark" | "light";
export type CodeWrapMode = "scroll" | "wrap";

export type PreviewSettings = {
  showHighlightBoundaries: boolean;
  showHtmlComments: boolean;
  codeWrap?: CodeWrapMode;
  excludedDirectories: string[];
  fontScale: number;
  maxDepth: number;
  maxFiles: number;
  markdownExtensions: string[];
  theme?: ThemeMode;
  wideLayout: boolean;
  wideTables: boolean;
  inlineComments: boolean;
};

export type ResolvedPreviewSettings = PreviewSettings & {
  codeWrap: CodeWrapMode;
  theme: ThemeMode;
};
