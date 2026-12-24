import type { DocumentFilter as WireDocumentFilter } from "../gen/sadoku/preview/v1/preview_pb";
import type {
  DocumentFilter,
  DocumentFilterCriteria,
} from "../models/documentFilter";
import { connectRawMessage, previewClient } from "./connect";
import { parseDocumentTag } from "./tags";

const filterId = (value: bigint) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Invalid saved filter ID.");
  }
  return id;
};

const parseFilter = (filter: WireDocumentFilter): DocumentFilter => {
  const tags = filter.tags.map(parseDocumentTag);
  if (
    !filter.name.trim() ||
    tags.some(({ id }) => id <= 0) ||
    new Set(tags.map(({ id }) => id)).size !== tags.length
  ) {
    throw new Error("Invalid saved filter.");
  }
  return {
    id: filterId(filter.id),
    name: filter.name,
    query: filter.query,
    tags,
  };
};

export const loadDocumentFilters = async () => {
  const { filters } = await previewClient
    .listDocumentFilters({})
    .catch((error) => {
      throw new Error(
        connectRawMessage(error) || "Could not load saved filters.",
      );
    });
  const parsed = filters.map(parseFilter);
  if (new Set(parsed.map(({ id }) => id)).size !== parsed.length) {
    throw new Error("Duplicate saved filter ID.");
  }
  return parsed;
};

export const saveDocumentFilter = async ({
  id,
  name,
  query,
  tagIds,
}: DocumentFilterCriteria & { id?: number; name: string }) => {
  const saved = await previewClient
    .saveDocumentFilter({
      id: id === undefined ? undefined : BigInt(id),
      name,
      query,
      tagIds: tagIds.map((tagId) => BigInt(tagId)),
    })
    .catch((error) => {
      throw new Error(connectRawMessage(error) || "Could not save filter.");
    });
  const savedId = filterId(saved.id);
  if (id !== undefined && savedId !== id) {
    throw new Error("Saved filter ID does not match the updated filter.");
  }
  return savedId;
};

export const deleteDocumentFilter = async (id: number) => {
  await previewClient
    .deleteDocumentFilter({ id: BigInt(id) })
    .catch((error) => {
      throw new Error(
        connectRawMessage(error) || "Could not delete saved filter.",
      );
    });
};
