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
  savedFilter?: DocumentFilter | null,
) => {
  const [documentSearch, setDocumentSearch] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [tagSearch, setTagSearch] = useState("");
  const [usingSavedTags, setUsingSavedTags] = useState(false);
  const searchQuery = normalizeSearchText(documentSearch.trim());
  const savedTags = usingSavedTags ? savedFilter?.tags : undefined;
  const tags = useMemo(() => {
    const documentTags = collectDocumentTags(documents);
    if (!savedTags?.length) return documentTags;
    const byId = new Map(documentTags.map((tag) => [tag.id, tag]));
    for (const tag of savedTags) byId.set(tag.id, tag);
    return [...byId.values()].sort((left, right) =>
      left.name.localeCompare(right.name),
    );
  }, [documents, savedTags]);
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
    usingSavedTags && selectedTagIds.length > 0 && activeTagIds.length === 0;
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
      setUsingSavedTags(filter.tags.length > 0);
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
      setUsingSavedTags(false);
      setDocumentSearch("");
      setSelectedTagIds([]);
      setTagSearch("");
    },
  };
};
