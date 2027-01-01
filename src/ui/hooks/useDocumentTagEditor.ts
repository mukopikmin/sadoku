import { useEffect, useMemo, useRef, useState } from "react";
import type { TagPickerOption } from "../components/ui/TagPicker";
import {
  appendDocumentTag,
  tagNameError,
  type TagReference,
} from "../models/tag";
import type { DocumentTag } from "../models/document";
import { findSimilarTags } from "../models/tagSuggestions";
import { errorMessage, listState } from "../models/uiState";
import { useTagActions, useTagsQuery } from "./useTags";

type Draft = { tags: DocumentTag[]; input: string };
type TagEditorState = Draft &
  (
    | { status: "editing" }
    | { status: "saving" }
    | { status: "error"; message: string }
  );

export const useDocumentTagEditor = (
  documentId: number,
  open: boolean,
  tags: DocumentTag[],
) => {
  const query = useTagsQuery(open);
  const actions = useTagActions(documentId);
  const [state, setState] = useState<TagEditorState>({
    status: "editing",
    tags,
    input: "",
  });
  const pending = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    pending.current = false;
    setState({ status: "editing", tags, input: "" });
    return () => {
      // Invalidate async work; this ref is a generation counter, not a DOM node.
      // oxlint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
    };
  }, [documentId, open, tags]);
  const allTags = useMemo(() => query.data ?? [], [query.data]);
  const trimmed = state.input.trim();
  const exact = allTags.find(({ name }) => name === trimmed);
  const options = useMemo(() => {
    const available = allTags.filter(
      ({ id }) => !state.tags.some((tag) => tag.id === id),
    );
    const matching = trimmed
      ? [
          ...available.filter(({ name }) => name === trimmed),
          ...findSimilarTags(state.input, available, available.length),
        ]
      : available;
    const items: TagPickerOption[] = matching.map((tag) => ({
      value: String(tag.id),
      label: tag.name,
      tag,
    }));
    if (trimmed && !exact && !state.tags.some(({ name }) => name === trimmed)) {
      items.push({ value: "create", label: `Create “${trimmed}”` });
    }
    return items;
  }, [allTags, state.tags, state.input, trimmed, exact]);
  const fail = (message: string) =>
    setState((current) => ({ ...current, status: "error", message }));
  const persist = async (next: TagReference[]) => {
    if (pending.current) return;
    pending.current = true;
    const started = generation.current;
    setState((current) => ({
      status: "saving",
      tags: current.tags,
      input: current.input,
    }));
    try {
      const saved = await actions.replace(next);
      if (started === generation.current)
        setState({ status: "editing", tags: saved, input: "" });
    } catch (error) {
      if (started === generation.current) fail(errorMessage(error));
    } finally {
      if (started === generation.current) pending.current = false;
    }
  };
  const addReference = (reference: TagReference) => {
    const candidate = appendDocumentTag(state.tags, reference);
    if ("message" in candidate) return fail(candidate.message);
    void persist(candidate.tags);
  };
  const add = (tag: DocumentTag) => {
    if (pending.current || !open || !query.isSuccess) return;
    addReference({ id: tag.id });
  };
  const submit = () => {
    if (!trimmed || pending.current || !open || !query.isSuccess) return;
    const message = tagNameError(trimmed);
    if (message) return fail(message);
    addReference(exact ? { id: exact.id } : { name: trimmed });
  };
  return {
    state,
    options,
    list: listState(query),
    change: (input: string) => {
      if (!pending.current)
        setState((current) => ({
          status: "editing",
          tags: current.tags,
          input,
        }));
    },
    add,
    submit,
    remove: (tag: DocumentTag) => {
      if (open && query.isSuccess)
        void persist(
          state.tags
            .filter(({ id }) => id !== tag.id)
            .map(({ id }) => ({ id })),
        );
    },
  };
};
