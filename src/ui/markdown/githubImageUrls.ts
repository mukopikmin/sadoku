import { defaultUrlTransform, type UrlTransform } from "react-markdown";
import { previewPath } from "../api/basePath";

export const createGitHubMarkdownUrlTransform = (
  documentId: number,
  ref: string,
): UrlTransform => {
  const endpoint = previewPath(
    `/__sadoku/documents/${documentId}/github-image`,
  );
  return (url, key, node) => {
    const safeUrl = defaultUrlTransform(url);
    if (
      node.tagName !== "img" ||
      key !== "src" ||
      !safeUrl ||
      URL.canParse(safeUrl) ||
      /^(?:[/\\]{2}|[#?])/.test(safeUrl)
    ) {
      return safeUrl;
    }

    const hashIndex = safeUrl.indexOf("#");
    const src = hashIndex < 0 ? safeUrl : safeUrl.slice(0, hashIndex);
    const hash = hashIndex < 0 ? "" : safeUrl.slice(hashIndex);
    return `${endpoint}?${new URLSearchParams({ ref, src })}${hash}`;
  };
};
