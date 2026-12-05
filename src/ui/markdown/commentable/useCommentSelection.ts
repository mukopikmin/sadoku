import { useCallback, useState } from "react";
import {
  type CommentRange,
  type CommentRangeSelection,
  resolveCommentRangeSelection,
} from "./commentRanges";
import type { CommentRangeSelectionOptions } from "./commentRendering";

type SelectionState =
  | { status: "none" }
  | { status: "reviewing"; commentId: number }
  | ({ status: "selected" | "composing" } & CommentRangeSelection);
export const useCommentSelection = () => {
  const [state, setState] = useState<SelectionState>({ status: "none" });
  const selectCommentRange = useCallback(
    (clickedRange: CommentRange, { extend }: CommentRangeSelectionOptions) => {
      setState((current) => {
        const hasRange =
          current.status === "selected" || current.status === "composing";
        const selected = resolveCommentRangeSelection(
          hasRange ? current.range : undefined,
          clickedRange,
          hasRange ? current.anchorLine : undefined,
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
  };
};
