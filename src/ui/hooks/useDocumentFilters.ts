import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  deleteDocumentFilter,
  loadDocumentFilters,
  saveDocumentFilter,
} from "../api/documentFilters";
import type {
  DocumentFilter,
  DocumentFilterCriteria,
} from "../models/documentFilter";
import { documentFiltersQueryKey } from "./previewQueryKeys";
import { useAsyncAction } from "./useAsyncAction";

export const useDocumentFilters = () =>
  useQuery({
    queryKey: documentFiltersQueryKey,
    queryFn: loadDocumentFilters,
    staleTime: 0,
  });

type Editor =
  | { type: "save"; id?: number; name: string }
  | { type: "delete"; filter: DocumentFilter };

export const useDocumentFilterEditor = (filters: readonly DocumentFilter[]) => {
  const queryClient = useQueryClient();
  const [selectedId, select] = useState<number>();
  const [editor, setEditor] = useState<Editor>();
  const action = useAsyncAction();
  const pending = action.state.status === "pending";
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: documentFiltersQueryKey });
  const open = (next: Editor) => {
    action.reset();
    setEditor(next);
  };

  return {
    editor,
    pending,
    selected: filters.find(({ id }) => id === selectedId),
    select,
    error: action.state.status === "error" ? action.state.message : undefined,
    openSave: (filter?: DocumentFilter) =>
      open({ type: "save", id: filter?.id, name: filter?.name ?? "" }),
    openDelete: (filter: DocumentFilter) => open({ type: "delete", filter }),
    close: () => {
      if (!pending) setEditor(undefined);
    },
    changeName: (name: string) => {
      if (!pending && editor?.type === "save") {
        action.reset();
        setEditor({ ...editor, name });
      }
    },
    save: async (criteria: DocumentFilterCriteria) => {
      if (editor?.type !== "save" || !editor.name.trim()) return;
      await action.run(async () => {
        const id = await saveDocumentFilter({
          ...criteria,
          id: editor.id,
          name: editor.name.trim(),
        });
        await refresh();
        select(id);
        setEditor(undefined);
      });
    },
    remove: async () => {
      if (editor?.type !== "delete") return;
      await action.run(async () => {
        await deleteDocumentFilter(editor.filter.id);
        await refresh();
        select(undefined);
        setEditor(undefined);
      });
    },
  };
};
