import type {
  DocumentFilter,
  DocumentFilterCriteria,
} from "../models/documentFilter";
import { connectRawMessage, previewClient } from "./connect";
import { parseDocumentTag } from "./tags";

export const loadDocumentFilter = async (): Promise<DocumentFilter | null> => {
  const { filter } = await previewClient
    .getDocumentFilter({})
    .catch((error) => {
      throw new Error(
        connectRawMessage(error) || "Could not load saved filter.",
      );
    });
  if (!filter) return null;
  const tags = filter.tags.map(parseDocumentTag);
  if (
    tags.some(({ id }) => id <= 0) ||
    new Set(tags.map(({ id }) => id)).size !== tags.length
  ) {
    throw new Error("Invalid saved filter.");
  }
  return { query: filter.query, tags };
};

export const saveDocumentFilter = async ({
  query,
  tagIds,
}: DocumentFilterCriteria) => {
  await previewClient
    .saveDocumentFilter({ query, tagIds: tagIds.map((id) => BigInt(id)) })
    .catch((error) => {
      throw new Error(connectRawMessage(error) || "Could not save filter.");
    });
};

export const deleteDocumentFilter = async () => {
  await previewClient.deleteDocumentFilter({}).catch((error) => {
    throw new Error(
      connectRawMessage(error) || "Could not delete saved filter.",
    );
  });
};
