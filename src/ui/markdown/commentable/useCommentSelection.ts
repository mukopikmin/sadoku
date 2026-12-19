import { useCallback, useState } from "react";
import {
  type CommentRange,
  resolveCommentRangeSelection,
} from "./commentRanges";
import type { CommentRangeSelectionOptions } from "./commentRendering";

type SelectionState =
  | { status: "none" }
  | {
      status: "selected" | "composing";
      range: CommentRange;
      anchor: CommentRange;
    };

// A draft may follow an intact selection, but must never silently change
// targets when the selected text is edited, deleted or duplicated.
const relocate = (range: CommentRange, before: string, after: string) => {
  const lines = before.split(/\r?\n/);
  const text = lines.slice(range.startLine - 1, range.endLine).join("\n");
  if (!text.trim()) return;
  const needle = "\n" + text + "\n";
  const oldText = "\n" + lines.join("\n") + "\n";
  const updated = "\n" + after.replaceAll("\r\n", "\n") + "\n";
  const index = updated.indexOf(needle);
  if (
    index < 0 ||
    index !== updated.lastIndexOf(needle) ||
    oldText.indexOf(needle) !== oldText.lastIndexOf(needle)
  )
    return;
  const startLine = updated.slice(0, index).split("\n").length;
  return { startLine, endLine: startLine + range.endLine - range.startLine };
};

export const useCommentSelection = (markdown = "") => {
  const [state, setState] = useState<SelectionState>({ status: "none" });
  const [document, setDocument] = useState(() => ({
    markdown,
    drafts: new Map<number, string>(),
    generation: 0,
  }));
  const [unplacedDraft, setUnplacedDraft] = useState("");
  if (document.markdown !== markdown) {
    const drafts = new Map<number, string>();
    const moved =
      state.status === "none"
        ? undefined
        : relocate(state.range, document.markdown, markdown);
    if (state.status !== "none") {
      if (moved) {
        const delta = moved.startLine - state.range.startLine;
        setState({
          ...state,
          range: moved,
          anchor: {
            startLine: state.anchor.startLine + delta,
            endLine: state.anchor.endLine + delta,
          },
        });
      } else setState({ status: "none" });
    }
    const detached: string[] = [];
    for (const [line, draft] of document.drafts) {
      if (state.status === "composing" && line === state.range.endLine) {
        if (moved) drafts.set(moved.endLine, draft);
        else detached.push(draft);
      } else {
        const destination = relocate(
          { startLine: line, endLine: line },
          document.markdown,
          markdown,
        );
        if (destination) drafts.set(destination.endLine, draft);
        else detached.push(draft);
      }
    }
    if (detached.length)
      setUnplacedDraft(
        [unplacedDraft, ...detached].filter(Boolean).join("\n\n"),
      );
    // Remount editors only when their line-keyed drafts have been relocated.
    setDocument({
      markdown,
      drafts,
      generation: document.generation + Number(document.drafts.size > 0),
    });
  }
  const selectCommentRange = useCallback(
    (clickedRange: CommentRange, { extend }: CommentRangeSelectionOptions) => {
      setState((current) => {
        const selected = resolveCommentRangeSelection(
          current.status === "none" ? undefined : current.range,
          clickedRange,
          current.status === "none" ? undefined : current.anchor,
          extend,
        );
        return selected.range
          ? { status: "selected", ...selected }
          : { status: "none" };
      });
    },
    [],
  );
  const openCommentForm = useCallback(
    () =>
      setState((current) =>
        current.status === "none"
          ? current
          : { ...current, status: "composing" },
      ),
    [],
  );
  const closeCommentForm = useCallback(() => setState({ status: "none" }), []);
  return {
    state,
    selectCommentRange,
    openCommentForm,
    closeCommentForm,
    drafts: document.drafts,
    generation: document.generation,
    unplacedDraft,
    dismissDraft: () => setUnplacedDraft(""),
  };
};
