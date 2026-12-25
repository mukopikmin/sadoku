import { useInfiniteQuery } from "@tanstack/react-query";
import { loadDocumentSyncHistory } from "../api/documentSyncHistory";
import { documentSyncHistoryQueryKey } from "./previewQueryKeys";

export const useDocumentSyncHistory = (documentId: number) => {
  const history = useInfiniteQuery({
    queryKey: documentSyncHistoryQueryKey(documentId),
    queryFn: ({ pageParam, signal }) =>
      loadDocumentSyncHistory(documentId, pageParam, signal),
    initialPageParam: 0n,
    getNextPageParam: (page) => page.nextBeforeId || undefined,
    staleTime: 0,
    gcTime: 0,
  });
  if (history.isPending) return { status: "loading" } as const;
  if (history.isError && !history.isFetchNextPageError) {
    return {
      status: "error",
      retry: () => void history.refetch(),
    } as const;
  }
  const events = history.data?.pages.flatMap((page) => page.events) ?? [];
  if (events.length === 0) return { status: "empty" } as const;
  return {
    status: "ready",
    events,
    more: history.hasNextPage ? () => void history.fetchNextPage() : undefined,
    fetching: history.isFetching,
    loadingMore: history.isFetchingNextPage,
    nextPageError: history.isFetchNextPageError,
  } as const;
};
