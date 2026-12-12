import { useRef, useSyncExternalStore } from "react";
import type { CommentActions } from "../../api/commentActions";
import { errorMessage } from "../../models/uiState";
import type { CommentRange } from "./commentRanges";
import { useCommentRenderingContext } from "./commentRendering";

type ComposerState =
  | { status: "editing" | "saving"; draft: string }
  | { status: "error"; draft: string; message: string };

const emptyDraft: ComposerState = { status: "editing", draft: "" };

// Keep drafts and pending requests with the preview when the form moves.
export const createCommentDrafts = () => {
  const drafts = new Map<number, ComposerState>();
  const listeners = new Set<() => void>();
  return {
    get: (line: number) => drafts.get(line) ?? emptyDraft,
    set: (line: number, state: ComposerState) => {
      if (state.status === "editing" && !state.draft) drafts.delete(line);
      else drafts.set(line, state);
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

type Options = {
  actions: CommentActions;
  sourceRange: CommentRange;
  activeRange?: CommentRange;
  selectedRange?: CommentRange;
  onCloseCommentForm: () => void;
};

const suggestionBody = (replacement: string) => {
  const longest = Math.max(
    0,
    ...[...replacement.matchAll(/`+/g)].map((match) => match[0].length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}suggest\n${replacement}\n${fence}`;
};

export const useCommentComposer = ({
  actions,
  sourceRange,
  activeRange,
  selectedRange,
  onCloseCommentForm,
}: Options) => {
  const { markdown, drafts } = useCommentRenderingContext();
  if (!drafts) throw new Error("Missing comment drafts.");
  const line = sourceRange.startLine;
  const getState = () => drafts.get(line);
  const state = useSyncExternalStore(drafts.subscribe, getState, getState);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingRange = activeRange ?? selectedRange ?? sourceRange;
  const change = (draft: string) => {
    if (getState().status === "saving") return;
    drafts.set(line, { status: "editing", draft });
  };
  const create = async () => {
    const current = getState();
    const body = current.draft.trim();
    if (!body || current.status === "saving") return;
    drafts.set(line, { status: "saving", draft: current.draft });
    try {
      await actions.onCreateComment(
        pendingRange.startLine,
        body,
        pendingRange.endLine,
      );
      drafts.set(line, emptyDraft);
      onCloseCommentForm();
    } catch (error) {
      drafts.set(line, {
        status: "error",
        draft: current.draft,
        message: errorMessage(error),
      });
    }
  };
  return {
    state,
    pendingRange,
    textareaRef,
    change,
    create,
    insertSuggestion: () => {
      if (getState().status === "saving") return;
      const selected = markdown
        .split(/\r?\n/)
        .slice(pendingRange.startLine - 1, pendingRange.endLine)
        .join("\n");
      change(
        `${state.draft}${state.draft ? "\n\n" : ""}${suggestionBody(selected)}`,
      );
      textareaRef.current?.focus();
    },
  };
};
