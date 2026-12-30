import { useEffect, useRef, useState } from "react";
import type { CommentActions } from "../../api/commentActions";
import {
  canExportCommentToGitHub,
  type Comment,
  type GitHubCommentExport,
} from "../../models/comment";

type BulkOperation = "resolve" | "reopen" | "delete" | "export";
type BulkFailure = { comment: Comment; message: string };
type ExportSuccess = { comment: Comment; result: GitHubCommentExport };
type BulkActionState =
  | { status: "idle" }
  | { status: "pending"; operation: BulkOperation }
  | { status: "error"; message: string }
  | { status: "exported"; saved: ExportSuccess[]; failed: BulkFailure[] };

export const useCommentBulkActions = (
  comments: Comment[],
  actions: CommentActions,
) => {
  const [selection, setSelection] = useState<number[]>([]);
  const [state, setState] = useState<BulkActionState>({ status: "idle" });
  const pending = useRef(false);
  const selectedComments = selection
    .map((id) => comments.find((comment) => comment.id === id))
    .filter((comment) => comment !== undefined);
  const selectedIds = selectedComments.map((comment) => comment.id);
  const exportableComments = selectedComments.filter(canExportCommentToGitHub);

  useEffect(() => {
    setSelection((current) => {
      const remaining = current.filter((id) =>
        comments.some((comment) => comment.id === id),
      );
      return remaining.length === current.length ? current : remaining;
    });
  }, [comments]);

  const clearSelection = () => {
    if (pending.current) return;
    setSelection([]);
    setState({ status: "idle" });
  };

  const toggle = (id: number) => {
    if (pending.current) return;
    setSelection((current) =>
      current.includes(id)
        ? current.filter((selected) => selected !== id)
        : [...current, id],
    );
  };

  const toggleAll = () => {
    if (pending.current) return;
    setSelection(
      selectedIds.length === comments.length
        ? []
        : comments.map((comment) => comment.id),
    );
  };

  const run = async (operation: BulkOperation) => {
    if (pending.current || selectedIds.length === 0) return false;
    let targets = selectedComments;
    if (operation === "resolve") {
      targets = selectedComments.filter(
        (comment) => comment.state !== "resolved",
      );
    } else if (operation === "reopen") {
      targets = selectedComments.filter(
        (comment) => comment.state === "resolved",
      );
    } else if (operation === "export") {
      targets = exportableComments;
    }
    const action = {
      resolve: actions.onResolveComment,
      reopen: actions.onReopenComment,
      delete: actions.onDeleteComment,
      export: actions.onExportComment,
    }[operation];
    if (!action || targets.length === 0) return false;
    pending.current = true;
    setState({ status: "pending", operation });
    const failed: BulkFailure[] = [];
    const saved: ExportSuccess[] = [];
    // Mutations may share the document or pending GitHub review. Keep them
    // sequential and continue after individual failures.
    for (const comment of targets) {
      try {
        const result = await action(comment.id);
        if (result) saved.push({ comment, result });
      } catch (error) {
        failed.push({
          comment,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const targetIds = new Set(targets.map((comment) => comment.id));
    setSelection([
      ...selectedIds.filter((id) => !targetIds.has(id)),
      ...failed.map(({ comment }) => comment.id),
    ]);
    if (operation === "export") {
      setState({ status: "exported", saved, failed });
    } else if (failed.length > 0) {
      setState({
        status: "error",
        message: `Could not ${operation} ${failed.length} of ${targets.length} selected comments. ${failed[0].message}`,
      });
    } else {
      setState({ status: "idle" });
    }
    pending.current = false;
    return failed.length === 0;
  };

  return {
    clearSelection,
    exportableComments,
    isPending: state.status === "pending",
    run,
    selectedComments,
    selectedIds,
    state,
    toggle,
    toggleAll,
  };
};
