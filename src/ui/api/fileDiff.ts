import { connectRawMessage, previewClient } from "./connect";

export const applyFileDiff = async (documentId: number, diff: string) => {
  const result = await previewClient
    .applyFileDiff({ documentId: BigInt(documentId), diff })
    .catch((error) => {
      throw new Error(connectRawMessage(error) || "Failed to apply the patch.");
    });
  return result.relativePath;
};
