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
  const drafts = new Map<
    number,
    { range: CommentRange; state: ComposerState }
  >();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const set = (line: number, range: CommentRange, state: ComposerState) => {
    if (state.status === "editing" && !state.draft) drafts.delete(line);
    else drafts.set(line, { range, state });
    notify();
  };
  return {
    get: (line: number) => drafts.get(line)?.state ?? emptyDraft,
    set,
    settle: (pending: ComposerState, state: ComposerState) => {
      for (const [line, entry] of drafts) {
        if (entry.state !== pending) continue;
        set(line, entry.range, state);
        return true;
      }
      return false;
    },
    relocate: (locate: (range: CommentRange) => CommentRange | undefined) => {
      const previous = [...drafts];
      drafts.clear();
      const detached: string[] = [];
      for (const [line, entry] of previous) {
        const range = locate(entry.range);
        if (!range) {
          detached.push(entry.state.draft);
          continue;
        }
        const destination = line + range.startLine - entry.range.startLine;
        if (drafts.has(destination)) detached.push(entry.state.draft);
        else drafts.set(destination, { range, state: entry.state });
      }
      notify();
      return detached;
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
    drafts.set(line, pendingRange, { status: "editing", draft });
  };
  const create = async () => {
    const current = getState();
    const body = current.draft.trim();
    if (!body || current.status === "saving") return;
    const pending: ComposerState = { status: "saving", draft: current.draft };
    drafts.set(line, pendingRange, pending);
    try {
      await actions.onCreateComment(
        pendingRange.startLine,
        body,
        pendingRange.endLine,
      );
      if (drafts.settle(pending, emptyDraft)) onCloseCommentForm();
    } catch (error) {
      drafts.settle(pending, {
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
