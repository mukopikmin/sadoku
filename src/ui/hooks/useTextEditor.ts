import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { errorMessage } from "../models/uiState";

export type TextEditorState =
  | { status: "closed" }
  | { status: "editing" | "saving"; draft: string }
  | { status: "error"; draft: string; message: string };

const closed: TextEditorState = { status: "closed" };
const subscribeToLocalState = () => () => {};

export const createTextEditorDrafts = () => {
  const states = new Map<string | number, TextEditorState>();
  const listeners = new Set<() => void>();
  return {
    get: (scope: string | number) => states.get(scope) ?? closed,
    set: (scope: string | number, state: TextEditorState) => {
      if (state.status === "closed") states.delete(scope);
      else states.set(scope, state);
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

type Options = {
  initialValue?: string;
  initiallyOpen?: boolean;
  allowEmpty?: boolean;
  scope?: string | number;
  drafts?: ReturnType<typeof createTextEditorDrafts>;
  onSave: (draft: string) => Promise<void | boolean>;
  onSaved?: () => void;
};

export const useTextEditor = ({
  initialValue = "",
  initiallyOpen = true,
  allowEmpty = false,
  scope,
  drafts,
  onSave,
  onSaved,
}: Options) => {
  const [localState, setLocalState] = useState<TextEditorState>(() =>
    initiallyOpen
      ? { status: "editing", draft: initialValue }
      : { status: "closed" },
  );
  const getState = () =>
    drafts && scope !== undefined ? drafts.get(scope) : localState;
  const state = useSyncExternalStore(
    drafts?.subscribe ?? subscribeToLocalState,
    getState,
    getState,
  );
  const setState = (next: TextEditorState) => {
    if (drafts && scope !== undefined) drafts.set(scope, next);
    else setLocalState(next);
  };
  const pending = useRef(false);
  const generation = useRef(0);
  // Prop refreshes preserve unsaved edits; a different scope starts a new editor.
  useEffect(() => {
    if (drafts && scope !== undefined) return;
    generation.current++;
    pending.current = false;
    setLocalState(
      initiallyOpen
        ? { status: "editing", draft: initialValue }
        : { status: "closed" },
    );
    return () => {
      // Invalidate async work; this ref is a generation counter, not a DOM node.
      // oxlint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
    };
    // Only a scope change resets the editor; refreshed props preserve its draft.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, scope]);
  const isSaving = () => pending.current || getState().status === "saving";
  return {
    state,
    open: (draft = initialValue) => {
      if (!isSaving()) setState({ status: "editing", draft });
    },
    close: () => {
      if (!isSaving()) setState({ status: "closed" });
    },
    change: (draft: string) => {
      if (!isSaving() && getState().status !== "closed")
        setState({ status: "editing", draft });
    },
    save: async () => {
      const current = getState();
      if (
        current.status === "closed" ||
        isSaving() ||
        (!allowEmpty && !current.draft.trim())
      )
        return false;
      const { draft } = current;
      const started = generation.current;
      pending.current = true;
      setState({ status: "saving", draft });
      try {
        const saved = await onSave(draft);
        if (started !== generation.current) return false;
        if (saved === false) {
          setState({ status: "editing", draft });
          return false;
        }
        setState({ status: "closed" });
        onSaved?.();
        return true;
      } catch (error) {
        if (started === generation.current)
          setState({ status: "error", draft, message: errorMessage(error) });
        return false;
      } finally {
        if (started === generation.current) pending.current = false;
      }
    },
  };
};
