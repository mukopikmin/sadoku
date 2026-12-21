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

export const previewSettingsDefaults = {
  showHighlightBoundaries: false,
  showHtmlComments: true,
  codeWrap: "scroll",
  excludedDirectories: [".git", "node_modules"],
  fontScale: 1,
  markdownExtensions: [".md", ".markdown"],
  maxDepth: 2,
  maxFiles: 20,
  wideLayout: false,
  wideTables: false,
  inlineComments: false,
} satisfies Omit<ResolvedPreviewSettings, "theme">;

const FONT_SCALES = [0.75, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5] as const;

export const minimumFontScale = FONT_SCALES[0];
export const maximumFontScale = FONT_SCALES[FONT_SCALES.length - 1];

export const isValidFontScale = (scale: number) =>
  Number.isFinite(scale) &&
  scale >= minimumFontScale &&
  scale <= maximumFontScale;

export const getAdjacentFontScales = (fontScale: number) => ({
  decrease:
    FONT_SCALES.findLast((scale) => scale < fontScale) ?? minimumFontScale,
  increase: FONT_SCALES.find((scale) => scale > fontScale) ?? maximumFontScale,
});

export const isValidExcludedDirectory = (directory: string) =>
  directory.length > 0 &&
  directory !== "." &&
  directory !== ".." &&
  !directory.includes("/") &&
  !directory.includes("\\");

export const isValidMarkdownExtension = (extension: string) =>
  /^\.[^.\\/]+$/.test(extension);

export const isValidExcludedDirectories = (directories: readonly string[]) =>
  directories.every(isValidExcludedDirectory) &&
  new Set(directories).size === directories.length;

export const isValidMarkdownExtensions = (extensions: readonly string[]) =>
  extensions.length > 0 &&
  extensions.every(isValidMarkdownExtension) &&
  new Set(extensions.map((extension) => extension.toLowerCase())).size ===
    extensions.length;

export const isValidMaxDepth = (value: number) =>
  Number.isInteger(value) && value >= 0;

export const isValidMaxFiles = (value: number) =>
  Number.isInteger(value) && value >= 1;
