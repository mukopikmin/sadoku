import type { DocumentSyncEvent } from "../gen/sadoku/preview/v1/preview_pb";
import { connectHttpStatus, previewClient } from "./connect";

const toSyncEvent = ({ id, url, syncedAt }: DocumentSyncEvent) => {
  const destination = new URL(url);
  const date = new Date(syncedAt);
  if (
    id <= 0n ||
    (destination.protocol !== "http:" && destination.protocol !== "https:") ||
    destination.username ||
    destination.password ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString() !== syncedAt
  ) {
    throw new Error("Invalid sync history response.");
  }
  return { id, url: destination.href, syncedAt };
};

export const loadDocumentSyncHistory = async (
  documentId: number,
  beforeId: bigint,
  signal: AbortSignal,
) => {
  const response = await previewClient
    .listDocumentSyncHistory(
      { documentId: BigInt(documentId), beforeId },
      { signal },
    )
    .catch((error) => {
      throw new Error(
        `Failed to load sync history: ${connectHttpStatus(error)}`,
      );
    });
  const events = response.events.map(toSyncEvent);
  const { nextBeforeId } = response;
  if (
    nextBeforeId !== 0n &&
    (nextBeforeId === beforeId || events.at(-1)?.id !== nextBeforeId)
  ) {
    throw new Error("Invalid sync history cursor.");
  }
  return { events, nextBeforeId };
};
