import { CodeBlock } from "@chakra-ui/react";
import { Fragment, Suspense, use, type ReactNode } from "react";
import type { BundledLanguage, ThemedToken } from "shiki";
import type { LineChange } from "../models/lineDiff";
import { loadHighlighter, themes } from "./shikiAdapter";

type RevisionCodeProps = {
  code: string;
  language?: string;
  lines: LineChange[][];
};

// Tokenize the current source only. Removed characters do not consume tokens.
const renderLines = (lines: LineChange[][], tokens?: ThemedToken[][]) => {
  let current = 0;
  return lines.map((runs, index) => {
    const row = tokens?.[current];
    if (runs.some((run) => run.kind !== "removed")) current++;
    let token = 0;
    let offset = 0;
    return (
      <Fragment key={index}>
        {index > 0 && "\n"}
        {runs.map(({ kind, text }, i) => {
          if (kind === "removed")
            return (
              <del key={i} className="revision-inline-deletion">
                {text}
              </del>
            );
          const parts: ReactNode[] = [];
          let start = 0;
          while (row && token < row.length && start < text.length) {
            const { content, color } = row[token];
            const size = Math.min(content.length - offset, text.length - start);
            parts.push(
              <span key={token} style={{ color }}>
                {text.slice(start, start + size)}
              </span>,
            );
            start += size;
            offset += size;
            if (offset === content.length) {
              token++;
              offset = 0;
            }
          }
          if (start < text.length) parts.push(text.slice(start));
          return kind === "added" ? (
            <ins key={i} className="revision-inline-addition">
              {parts}
            </ins>
          ) : (
            <Fragment key={i}>{parts}</Fragment>
          );
        })}
      </Fragment>
    );
  });
};

const Highlighted = ({
  code,
  language,
  lines,
  dark,
}: RevisionCodeProps & { dark: boolean }) => {
  const highlighter = use(loadHighlighter());
  const lang = highlighter
    .getLoadedLanguages()
    .find((loaded): loaded is BundledLanguage => loaded === language);
  if (!lang) return renderLines(lines);
  let tokens;
  try {
    tokens = highlighter.codeToTokens(code, {
      lang,
      theme: dark ? themes.dark : themes.light,
    }).tokens;
  } catch {
    // Unsupported languages still show the changes.
  }
  return renderLines(lines, tokens);
};

export const RevisionCode = (props: RevisionCodeProps) => (
  <Suspense fallback={renderLines(props.lines)}>
    <CodeBlock.Context>
      {({ meta }) => (
        <Highlighted {...props} dark={meta?.colorScheme === "dark"} />
      )}
    </CodeBlock.Context>
  </Suspense>
);
