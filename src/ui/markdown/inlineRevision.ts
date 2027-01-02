import type { PhrasingContent, RootContent } from "mdast";
import { compareLines, type LineChange } from "../models/lineDiff";

declare module "hast" {
  interface TextData {
    revisionLines?: LineChange[][];
  }
}

const maxEdits = 4;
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
  if (node.type === "table")
    return node.children.flatMap((row) => row.children);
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

// Pair lines only within a change bounded by unchanged lines.
const compareCodeLines = (
  previous: string,
  current: string,
  compareText: (left: string, right: string) => LineChange[] | undefined,
) => {
  const lines = compareLines(previous.split(/\r?\n/), current.split(/\r?\n/));
  const result: LineChange[][] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (line.kind === "unchanged") {
      compareText(line.text, line.text);
      result.push([line]);
      i++;
      continue;
    }
    const removed: string[] = [];
    const added: string[] = [];
    while (i < lines.length && lines[i].kind !== "unchanged") {
      const change = lines[i++];
      if (change.kind === "removed") removed.push(change.text);
      else added.push(change.text);
    }
    if (removed.length && added.length && removed.length !== added.length)
      return;
    const count = Math.max(removed.length, added.length);
    if (count > maxEdits) return;
    for (let j = 0; j < count; j++) {
      if (removed[j] === "" || added[j] === "") return;
      const runs = compareText(removed[j] ?? "", added[j] ?? "");
      if (!runs) return;
      result.push(runs);
    }
  }
  return result;
};

// Build replacements separately so a later mismatch leaves the original tree intact.
export const applyInlineRevision = (
  before: RootContent,
  after: RootContent,
  oldReferences: ReadonlyMap<string, string>,
  currentReferences: ReadonlyMap<string, string>,
) => {
  if (before.type !== after.type) return false;
  if (before.type === "table" && after.type === "table") {
    if (
      before.children.length !== after.children.length ||
      before.align?.length !== after.align?.length ||
      before.align?.some((align, index) => align !== after.align?.[index]) ||
      before.children.some(
        (row, index) =>
          row.children.length !== after.children[index].children.length,
      )
    )
      return false;
  }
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
    return runs;
  };

  const readable = () =>
    edits > 0 &&
    edits <= maxEdits &&
    (shortReplacement || 2 * common >= Math.max(oldLength, currentLength));

  if (before.type === "code" && after.type === "code") {
    if (
      before.lang !== after.lang ||
      before.meta !== after.meta ||
      /^(mermaid|diff|patch|suggest)$/i.test(after.lang ?? "")
    )
      return false;
    const revisionLines = compareCodeLines(
      before.value,
      after.value,
      compareText,
    );
    if (!revisionLines || !readable()) return false;
    // Keep current code as the only source text for the code block and clipboard.
    after.data = {
      ...after.data,
      hChildren: [
        { type: "text", value: after.value + "\n", data: { revisionLines } },
      ],
    };
    return true;
  }

  const compareSpans = (
    old: PhrasingContent[],
    current: PhrasingContent[],
  ): PhrasingContent[] | undefined => {
    if (!old.length && current.length === 1 && current[0].type === "text")
      return compareText("", current[0].value)?.map(renderRun);
    if (!current.length && old.length === 1 && old[0].type === "text")
      return compareText(old[0].value, "")?.map(renderRun);
    if (old.length !== current.length) return;
    const result: PhrasingContent[] = [];
    for (const [index, right] of current.entries()) {
      const left = old[index];
      if (left.type !== right.type) return;
      if (left.type === "text" && right.type === "text") {
        result.push(
          ...(compareText(left.value, right.value)?.map(renderRun) ?? [right]),
        );
      } else if (left.type === "inlineCode" && right.type === "inlineCode") {
        // CommonMark converts line endings in code spans to spaces.
        const children = compareText(
          left.value.replace(/\r?\n|\r/g, " "),
          right.value.replace(/\r?\n|\r/g, " "),
        )?.map(renderRun);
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
    if (!children || edits > maxEdits) return false;
    updates.push({ row, children });
  }
  if (!readable()) return false;
  for (const { row, children } of updates) row.children = children;
  return true;
};
