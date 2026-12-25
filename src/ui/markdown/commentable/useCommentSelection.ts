import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  type CommentRange,
  type CommentRangeSelection,
  resolveCommentRangeSelection,
} from "./commentRanges";
import type { CommentRangeSelectionOptions } from "./commentRendering";
import { createCommentDrafts } from "./useCommentComposer";

type SelectionState =
  | { status: "none" }
  | { status: "reviewing"; commentId: number }
  | ({ status: "selected" | "composing" } & CommentRangeSelection);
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
  const [drafts] = useState(createCommentDrafts);
  const [unplacedDraft, setUnplacedDraft] = useState("");
  const [previousMarkdown, setPreviousMarkdown] = useState(markdown);
  if (previousMarkdown !== markdown) {
    setPreviousMarkdown(markdown);
    if (state.status === "selected" || state.status === "composing") {
      const range = relocate(state.range, previousMarkdown, markdown);
      if (range) {
        const delta = range.startLine - state.range.startLine;
        setState({
          ...state,
          range,
          actionLine: state.actionLine + delta,
          anchor: {
            startLine: state.anchor.startLine + delta,
            endLine: state.anchor.endLine + delta,
          },
        });
      } else setState({ status: "none" });
    }
  }
  const draftMarkdown = useRef(markdown);
  useLayoutEffect(() => {
    const before = draftMarkdown.current;
    if (before === markdown) return;
    draftMarkdown.current = markdown;
    const detached = drafts.relocate((range) =>
      relocate(range, before, markdown),
    );
    if (detached.length) {
      setUnplacedDraft((current) =>
        [current, ...detached].filter(Boolean).join("\n\n"),
      );
    }
  }, [drafts, markdown]);
  const selectCommentRange = useCallback(
    (clickedRange: CommentRange, { extend }: CommentRangeSelectionOptions) => {
      setState((current) => {
        const hasRange =
          current.status === "selected" || current.status === "composing";
        const selected = resolveCommentRangeSelection(
          hasRange ? current.range : undefined,
          clickedRange,
          hasRange ? current.anchor : undefined,
          extend,
        );
        return selected
          ? { status: "selected", ...selected }
          : { status: "none" };
      });
    },
    [],
  );
  const openCommentForm = useCallback(
    () =>
      setState((current) =>
        current.status === "selected"
          ? { ...current, status: "composing" }
          : current,
      ),
    [],
  );
  const closeCommentForm = useCallback(() => setState({ status: "none" }), []);
  const inspectComment = useCallback((commentId: number) => {
    setState({
      status: "reviewing",
      commentId,
    });
  }, []);
  return {
    inspectComment,
    state,
    selectCommentRange,
    openCommentForm,
    closeCommentForm,
    drafts,
    unplacedDraft,
    dismissDraft: () => setUnplacedDraft(""),
  };
};
