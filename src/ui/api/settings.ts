import {
  isValidExcludedDirectories,
  isValidFontScale,
  isValidMarkdownExtensions,
  isValidMaxFiles,
  previewSettingsDefaults,
  type PreviewSettings,
  type ResolvedPreviewSettings,
} from "../models/theme";
import type { Settings } from "../gen/sadoku/preview/v1/preview_pb";
import { previewClient } from "./connect";

type SettingsUpdate = Omit<
  ResolvedPreviewSettings,
  "wideLayout" | "wideTables" | "inlineComments"
> & {
  wideLayout?: boolean;
  wideTables?: boolean;
  inlineComments?: boolean;
};

const toPreviewSettings = (response: Settings): PreviewSettings => {
  const {
    codeWrap,
    excludedDirectories,
    fontScale,
    markdownExtensions,
    maxDepth,
    maxFiles,
    theme,
  } = response;
  if (theme !== undefined && theme !== "dark" && theme !== "light") {
    throw new Error("Settings response contained an invalid theme mode.");
  }
  if (codeWrap !== undefined && codeWrap !== "scroll" && codeWrap !== "wrap") {
    throw new Error("Settings response contained an invalid code wrap mode.");
  }
  if (!isValidMarkdownExtensions(markdownExtensions)) {
    throw new Error("Settings response contained invalid Markdown extensions.");
  }
  if (!isValidFontScale(fontScale)) {
    throw new Error("Settings response contained an invalid font scale.");
  }
  if (!isValidMaxFiles(maxFiles)) {
    throw new Error(
      "Settings response contained an invalid maximum file count.",
    );
  }
  if (!isValidExcludedDirectories(excludedDirectories)) {
    throw new Error(
      "Settings response contained invalid excluded directories.",
    );
  }
  return {
    showHighlightBoundaries: response.showHighlightBoundaries,
    showHtmlComments:
      response.showHtmlComments ?? previewSettingsDefaults.showHtmlComments,
    codeWrap,
    excludedDirectories,
    fontScale,
    maxDepth,
    maxFiles,
    markdownExtensions,
    theme,
    wideLayout: response.wideLayout ?? previewSettingsDefaults.wideLayout,
    wideTables: response.wideTables ?? previewSettingsDefaults.wideTables,
    inlineComments:
      response.inlineComments ?? previewSettingsDefaults.inlineComments,
  };
};

export const loadSettings = async (): Promise<PreviewSettings> => {
  return toPreviewSettings(await previewClient.getSettings({}));
};

export const saveSettings = async (
  update: SettingsUpdate,
): Promise<PreviewSettings> => {
  return toPreviewSettings(await previewClient.updateSettings(update));
};
