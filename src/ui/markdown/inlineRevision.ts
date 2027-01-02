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

const prose = (node: RootContent) => {
  if (node.type === "paragraph" || node.type === "heading") return node;
  if (node.type !== "list" || node.children.length !== 1) return;
  const item = node.children[0];
  if (item.checked != null || item.children.length !== 1) return;
  const paragraph = item.children[0];
  if (paragraph.type === "paragraph") return paragraph;
};

// Only rewrite plain text. Retain the current block's position for comments.
export const applyInlineRevision = (
  before: RootContent,
  after: RootContent,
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
  const old = prose(before);
  const current = prose(after);
  if (old?.children.length !== 1 || current?.children.length !== 1)
    return false;
  const left = old.children[0];
  const right = current.children[0];
  if (
    left.type !== "text" ||
    right.type !== "text" ||
    left.value === right.value
  )
    return false;

  const a = tokens(left.value);
  const b = tokens(right.value);
  const runs: { kind: LineChange["kind"]; value: string }[] = [];
  let common = 0;
  let edits = 0;
  for (const { kind, text: value } of compareLines(a, b)) {
    const last = runs.at(-1);
    if (kind === "unchanged") common += value.length;
    else if (!last || last.kind === "unchanged") edits++;
    if (last?.kind === kind) last.value += value;
    else runs.push({ kind, value });
  }

  // Keep rewrites and scattered changes readable as separate blocks.
  const changed = runs.filter((run) => run.kind !== "unchanged");
  const shortReplacement =
    edits === 1 &&
    changed.length === 2 &&
    changed.every(({ value }) => /^(?:[A-Za-z]{1,16}|\p{Nd}+)$/u.test(value));
  if (
    edits > 4 ||
    (!shortReplacement &&
      2 * common < Math.max(left.value.length, right.value.length))
  )
    return false;

  current.children = runs.map(({ kind, value }): PhrasingContent => {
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
  });
  return true;
};
