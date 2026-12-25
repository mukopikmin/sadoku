import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteDocumentFilter,
  loadDocumentFilter,
  saveDocumentFilter,
} from "../api/documentFilter";
import { documentFilterQueryKey } from "./previewQueryKeys";

export const useDocumentFilter = () =>
  useQuery({
    queryKey: documentFilterQueryKey,
    queryFn: loadDocumentFilter,
    staleTime: 0,
  });

export const useDocumentFilterMutations = () => {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: documentFilterQueryKey });
  const save = useMutation({
    mutationFn: saveDocumentFilter,
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: deleteDocumentFilter,
    onSuccess: refresh,
  });
  return { save, remove };
};
