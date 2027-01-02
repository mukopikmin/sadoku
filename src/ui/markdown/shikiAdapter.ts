import { createShikiAdapter } from "@chakra-ui/react";
import type { ShikiTransformer } from "shiki";

const languages = [
  "bash",
  "css",
  "diff",
  "html",
  "javascript",
  "json",
  "jsx",
  "kotlin",
  "markdown",
  "plaintext",
  "typescript",
  "tsx",
  "yaml",
] as const;

export const themes = {
  dark: "github-dark",
  light: "github-light",
} as const;

const diffPreview: ShikiTransformer = {
  preprocess(code) {
    return code.replace(
      /^(@{2,})(?: -\d+(?:,\d+)?)+ \+\d+(?:,\d+)? \1(?:[ \t][^\r\n]*)?(?:\r?\n|$)/gm,
      "",
    );
  },
  line(node, line) {
    const marker = this.tokens[line - 1]?.[0]?.content[0];
    if (marker !== "+" && marker !== "-") return;
    const kind = marker === "+" ? "addition" : "deletion";

    node.properties["data-diff-line"] = kind;
    for (const child of node.children) {
      if (child.type === "element") {
        child.properties.style = `color:var(--chakra-colors-syntax-${kind}-fg)`;
      }
    }
  },
};

let highlighterPromise:
  | ReturnType<(typeof import("shiki"))["createHighlighter"]>
  | undefined;

export const loadHighlighter = () =>
  (highlighterPromise ??= import("shiki").then(({ createHighlighter }) =>
    createHighlighter({
      langs: [...languages],
      themes: Object.values(themes),
    }),
  ));

const adapter = createShikiAdapter({
  load: async () => {
    const highlighter = await loadHighlighter();
    return {
      codeToHtml: (
        code: string,
        options: Parameters<typeof highlighter.codeToHtml>[1],
      ) =>
        highlighter.codeToHtml(
          code,
          options.lang === "diff"
            ? {
                ...options,
                transformers: [...(options.transformers ?? []), diffPreview],
              }
            : options,
        ),
    };
  },
  theme: themes,
});

export const shikiAdapter = {
  ...adapter,
  getHighlighter: (context: Parameters<typeof adapter.getHighlighter>[0]) => {
    const highlight = adapter.getHighlighter(context);
    return (props: Parameters<typeof highlight>[0]) => {
      try {
        return highlight(props);
      } catch {
        return { code: props.code, highlighted: false };
      }
    };
  },
};
