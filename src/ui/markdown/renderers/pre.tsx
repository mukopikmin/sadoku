import { Box, CodeBlock as ChakraCodeBlock } from "@chakra-ui/react";
import { Code, FilePenLine } from "lucide-react";
import { Children, isValidElement } from "react";
import type React from "react";
import { MermaidDiagram } from "../MermaidDiagram";
import { RevisionCode } from "../RevisionCode";
import { MarkdownCodeBlock } from "../MarkdownCodeBlock";
import { SuggestionApplyAction } from "../SuggestionApplyAction";
import type {
  MarkdownComponentProps,
  MarkdownElementProps,
} from "../rendererTypes";

const getCodeBlockText = (children: React.ReactNode): string => {
  if (
    children === null ||
    children === undefined ||
    typeof children === "boolean"
  ) {
    return "";
  }
  if (typeof children === "string" || typeof children === "number") {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(getCodeBlockText).join("");
  }
  if (typeof children === "object" && "props" in children) {
    return getCodeBlockText(
      (children as React.ReactElement<{ children?: React.ReactNode }>).props
        .children,
    );
  }
  return "";
};

const getCodeBlockLanguage = (
  children: React.ReactNode,
): string | undefined => {
  if (!children || Array.isArray(children) || typeof children !== "object") {
    return undefined;
  }
  if (!("props" in children)) return undefined;
  const className = (children as React.ReactElement<{ className?: string }>)
    .props.className;
  return className
    ?.split(/\s+/)
    .find((name) => name.startsWith("language-"))
    ?.slice("language-".length);
};

const LANGUAGE_LABELS: Readonly<Record<string, string>> = {
  bash: "Bash",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  css: "CSS",
  diff: "Diff",
  go: "Go",
  html: "HTML",
  java: "Java",
  javascript: "JavaScript",
  js: "JavaScript",
  json: "JSON",
  jsx: "JSX",
  kotlin: "Kotlin",
  markdown: "Markdown",
  md: "Markdown",
  php: "PHP",
  plaintext: "Plain Text",
  python: "Python",
  py: "Python",
  ruby: "Ruby",
  rb: "Ruby",
  rust: "Rust",
  rs: "Rust",
  shell: "Shell",
  sh: "Shell",
  sql: "SQL",
  swift: "Swift",
  ts: "TypeScript",
  tsx: "TSX",
  typescript: "TypeScript",
  xml: "XML",
  yaml: "YAML",
  yml: "YAML",
};

const formatCodeBlockLanguage = (language: string): string =>
  LANGUAGE_LABELS[language.toLowerCase()] ?? language;

const getCodeBlockLabel = (
  children: React.ReactNode,
  language: string | undefined,
): string | undefined => {
  const label =
    children &&
    !Array.isArray(children) &&
    typeof children === "object" &&
    "props" in children
      ? ((
          children as React.ReactElement<{
            "data-code-language-label"?: string;
          }>
        ).props["data-code-language-label"] ?? language)
      : language;
  return label ? formatCodeBlockLanguage(label) : undefined;
};

const getMermaidCodeText = (children: React.ReactNode): string | undefined => {
  const childElements = Children.toArray(children);
  if (childElements.length !== 1) return undefined;
  const child = childElements[0];
  if (
    !isValidElement<{ children?: React.ReactNode; className?: string }>(child)
  ) {
    return undefined;
  }
  if (!child.props.className?.match(/\blanguage-mermaid\b/)) return undefined;
  return String(child.props.children).replace(/\n$/, "");
};

export const renderMarkdownPre = (
  elementProps: Omit<MarkdownElementProps, "children">,
  children: React.ReactNode,
  suggestionCommentId?: number,
) => {
  const mermaidCode = getMermaidCodeText(children);
  if (mermaidCode !== undefined) {
    return <MermaidDiagram key={mermaidCode} source={mermaidCode} />;
  }

  const language = getCodeBlockLanguage(children);
  const label = getCodeBlockLabel(children, language);
  const code = getCodeBlockText(children).replace(/\n$/, "");
  const text = isValidElement<MarkdownComponentProps<"code">>(children)
    ? children.props.node?.children[0]
    : undefined;
  const lines = text?.type === "text" ? text.data?.revisionLines : undefined;
  const codeClass = `markdown-code-block language-${language ?? "plaintext"}`;
  const replacement = isValidElement<{
    "data-suggestion-replacement"?: string;
  }>(children)
    ? children.props["data-suggestion-replacement"]
    : undefined;

  return (
    <Box py="2">
      <MarkdownCodeBlock
        code={code}
        language={language ?? "plaintext"}
        borderColor="border.muted"
        borderRadius="sm"
        bg="canvas.subtle"
        color="code.fg"
        m="0"
      >
        {label && (
          <ChakraCodeBlock.Header>
            <ChakraCodeBlock.Title data-code-language-label="">
              {label === "suggest" ? (
                <FilePenLine aria-hidden="true" size="1em" />
              ) : (
                <Code aria-hidden="true" size="1em" />
              )}
              {label}
            </ChakraCodeBlock.Title>
            {suggestionCommentId !== undefined && replacement !== undefined && (
              <SuggestionApplyAction
                key={replacement}
                commentId={suggestionCommentId}
                replacement={replacement}
              />
            )}
          </ChakraCodeBlock.Header>
        )}
        <ChakraCodeBlock.Content>
          <ChakraCodeBlock.Code overflow="auto" {...elementProps}>
            {lines ? (
              <Box
                as="code"
                padding="var(--code-block-padding)"
                className={codeClass}
                display="block"
                lineHeight="1.5"
              >
                <RevisionCode code={code} language={language} lines={lines} />
              </Box>
            ) : (
              <ChakraCodeBlock.CodeText
                className={codeClass}
                display="block"
                lineHeight="1.5"
              />
            )}
          </ChakraCodeBlock.Code>
        </ChakraCodeBlock.Content>
      </MarkdownCodeBlock>
    </Box>
  );
};

export const MarkdownPre = ({
  children,
  node: _node,
  ...props
}: MarkdownComponentProps<"pre">) => renderMarkdownPre(props, children);
