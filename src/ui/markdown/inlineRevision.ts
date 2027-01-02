import type { PhrasingContent, RootContent } from "mdast";
import { compareLines, type LineChange } from "../models/lineDiff";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const tokens = (text: string) => {
  const result: string[] = [];
  let previousGroup = "";
  for (const { segment } of graphemes.segment(text)) {
    let group = "";
    if (/^[A-Za-z]$/.test(segment)) group = "word";
    if (/^\p{Nd}$/u.test(segment)) group = "number";
    if (group && group === previousGroup) result[result.length - 1] += segment;
    else result.push(segment);
    previousGroup = group;
  }
  return result;
};

const proseRows = (node: RootContent) => {
  if (node.type === "paragraph" || node.type === "heading") return [node];
  if (
    node.type === "blockquote" &&
    !node.data?.hProperties?.["data-markdown-alert"]
  ) {
    return node.children.map((child) =>
      child.type === "paragraph" ? child : undefined,
    );
  }
  if (node.type !== "list" || node.children.length !== 1) return [];
  const item = node.children[0];
  if (item.checked != null || item.children.length !== 1) return [];
  const paragraph = item.children[0];
  return paragraph.type === "paragraph" ? [paragraph] : [];
};

const renderRun = ({ kind, text: value }: LineChange): PhrasingContent => {
  if (kind === "unchanged") return { type: "text", value };
  // Keep deleted text out of rehype-slug's heading IDs.
  if (kind === "removed")
    return {
      type: "delete",
      children: [],
      data: {
        hName: "revision-inline-deletion",
        hProperties: { removedText: value },
      },
    };
  return {
    type: "emphasis",
    children: [{ type: "text", value }],
    data: {
      hName: "ins",
      hProperties: { className: ["revision-inline-addition"] },
    },
  };
};

// Build replacements separately so a later mismatch leaves the original tree intact.
export const applyInlineRevision = (
  before: RootContent,
  after: RootContent,
  oldReferences: ReadonlyMap<string, string>,
  currentReferences: ReadonlyMap<string, string>,
) => {
  if (before.type !== after.type) return false;
  if (
    before.type === "heading" &&
    after.type === "heading" &&
    before.depth !== after.depth
  )
    return false;
  if (
    before.type === "list" &&
    after.type === "list" &&
    (before.ordered !== after.ordered || before.start !== after.start)
  )
    return false;

  // Use the entire block as context, including unchanged formatted spans.
  let oldLength = 0;
  let currentLength = 0;
  let common = 0;
  let edits = 0;
  let shortReplacement = false;
  const compareText = (left: string, right: string) => {
    oldLength += left.length;
    currentLength += right.length;
    if (left === right) {
      common += left.length;
      return;
    }
    const runs: LineChange[] = [];
    for (const { kind, text } of compareLines(tokens(left), tokens(right))) {
      const last = runs.at(-1);
      if (kind === "unchanged") common += text.length;
      else if (!last || last.kind === "unchanged") edits++;
      if (last?.kind === kind) last.text += text;
      else runs.push({ kind, text });
    }
    const changed = runs.filter((run) => run.kind !== "unchanged");
    shortReplacement =
      edits === 1 &&
      changed.length === 2 &&
      changed.every(({ text }) => /^(?:[A-Za-z]{1,16}|\p{Nd}+)$/u.test(text));
    return runs.map(renderRun);
  };

  const compareSpans = (
    old: PhrasingContent[],
    current: PhrasingContent[],
  ): PhrasingContent[] | undefined => {
    if (old.length !== current.length) return;
    const result: PhrasingContent[] = [];
    for (const [index, right] of current.entries()) {
      const left = old[index];
      if (left.type !== right.type) return;
      if (left.type === "text" && right.type === "text") {
        result.push(...(compareText(left.value, right.value) ?? [right]));
      } else if (left.type === "inlineCode" && right.type === "inlineCode") {
        // CommonMark converts line endings in code spans to spaces.
        const children = compareText(
          left.value.replace(/\r?\n|\r/g, " "),
          right.value.replace(/\r?\n|\r/g, " "),
        );
        // Use the normal code renderer, keeping the contents literal.
        result.push(
          children
            ? { type: "emphasis", data: { hName: "code" }, children }
            : right,
        );
      } else if (right.type === "break") {
        result.push(right);
      } else {
        if (
          right.type !== "strong" &&
          right.type !== "emphasis" &&
          right.type !== "link" &&
          right.type !== "linkReference"
        )
          return;
        if (!("children" in left)) return;
        if (
          left.type === "link" &&
          right.type === "link" &&
          (left.url !== right.url || left.title !== right.title)
        )
          return;
        if (
          left.type === "linkReference" &&
          right.type === "linkReference" &&
          (left.identifier !== right.identifier ||
            oldReferences.get(left.identifier) !==
              currentReferences.get(right.identifier))
        )
          return;
        const children = compareSpans(left.children, right.children);
        if (!children) return;
        result.push({ ...right, children });
      }
    }
    return result;
  };

  const old = proseRows(before);
  const current = proseRows(after);
  if (!old.length || old.length !== current.length) return false;
  const updates = [];
  for (const [index, row] of current.entries()) {
    const previous = old[index];
    if (!row || !previous) return false;
    const children = compareSpans(previous.children, row.children);
    if (!children || edits > 4) return false;
    updates.push({ row, children });
  }
  if (
    !edits ||
    (!shortReplacement && 2 * common < Math.max(oldLength, currentLength))
  )
    return false;
  for (const { row, children } of updates) row.children = children;
  return true;
};
