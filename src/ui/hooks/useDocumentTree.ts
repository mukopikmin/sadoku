import { useMemo, useState } from "react";
import type { DocumentSummary } from "../models/document";
import type { DocumentFilter } from "../models/documentFilter";
import {
  collectDocumentTags,
  createDocumentTree,
  filterDocumentsByTags,
  filterTagsBySearch,
  reconcileSelectedTagIds,
} from "../models/documentTree";

const normalizeSearchText = (value: string) =>
  value.normalize("NFC").toLowerCase();

export const useDocumentTree = (
  documents: DocumentSummary[],
  savedFilters?: readonly DocumentFilter[],
) => {
  const [documentSearch, setDocumentSearch] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [tagSearch, setTagSearch] = useState("");
  const [appliedFilterId, setAppliedFilterId] = useState<number>();
  const searchQuery = normalizeSearchText(documentSearch.trim());
  const presetTags = savedFilters?.find(
    ({ id }) => id === appliedFilterId,
  )?.tags;
  const tags = useMemo(() => {
    const documentTags = collectDocumentTags(documents);
    if (!presetTags?.length) return documentTags;
    const byId = new Map(documentTags.map((tag) => [tag.id, tag]));
    for (const tag of presetTags) byId.set(tag.id, tag);
    return [...byId.values()].sort((left, right) =>
      left.name.localeCompare(right.name),
    );
  }, [documents, presetTags]);
  const activeTagIds = useMemo(
    () => reconcileSelectedTagIds(selectedTagIds, tags),
    [selectedTagIds, tags],
  );
  const selectedTags = useMemo(
    () => tags.filter((tag) => activeTagIds.includes(tag.id)),
    [activeTagIds, tags],
  );
  const matchingTags = useMemo(
    () => filterTagsBySearch(tags, tagSearch),
    [tags, tagSearch],
  );
  const unavailableTags =
    appliedFilterId !== undefined &&
    selectedTagIds.length > 0 &&
    activeTagIds.length === 0;
  const filteredDocuments = useMemo(() => {
    if (unavailableTags && !searchQuery) return [];
    const taggedDocuments = filterDocumentsByTags(documents, activeTagIds);
    if (!searchQuery) return taggedDocuments;
    const fromRoot =
      searchQuery.startsWith("./") || searchQuery.startsWith(".\\");
    const pathQuery = fromRoot ? searchQuery.slice(2) : searchQuery;
    const slashPathQuery = pathQuery.replaceAll("\\", "/");
    const matchesPath = (path: string, query: string) =>
      fromRoot ? path.startsWith(query) : path.includes(query);
    return taggedDocuments.filter(({ relativePath, title, displayTitle }) => {
      const path = normalizeSearchText(relativePath);
      return (
        matchesPath(path, pathQuery) ||
        (slashPathQuery !== pathQuery && matchesPath(path, slashPathQuery)) ||
        normalizeSearchText(displayTitle ?? title).includes(searchQuery)
      );
    });
  }, [activeTagIds, documents, searchQuery, unavailableTags]);
  const rootNode = useMemo(
    () => createDocumentTree(filteredDocuments),
    [filteredDocuments],
  );

  return {
    state: {
      status: filteredDocuments.length
        ? ("ready" as const)
        : ("empty" as const),
      tags,
      selectedTags,
      activeTagIds,
      unavailableTags,
      matchingTags,
      filteredDocuments,
      rootNode,
      documentSearch,
      searchQuery,
      tagSearch,
    },
    setDocumentSearch,
    applySavedFilter: (filter: DocumentFilter) => {
      setAppliedFilterId(filter.id);
      setDocumentSearch(filter.query);
      setSelectedTagIds(filter.tags.map(({ id }) => id));
      setTagSearch("");
    },
    selectTag: (id: number) => {
      setSelectedTagIds((current) => {
        const active = reconcileSelectedTagIds(current, tags);
        if (active.includes(id)) return active.filter((value) => value !== id);
        return [...active, id];
      });
      setTagSearch("");
    },
    removeTag: (id: number) => {
      setSelectedTagIds((current) => current.filter((value) => value !== id));
    },
    setTagSearch,
    clear: () => {
      setAppliedFilterId(undefined);
      setDocumentSearch("");
      setSelectedTagIds([]);
      setTagSearch("");
    },
  };
};
