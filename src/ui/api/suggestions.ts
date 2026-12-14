import { connectRawMessage, previewClient } from "./connect";

export const applySuggestion = async (
  documentId: number,
  commentId: number,
  replacement: string,
) => {
  const result = await previewClient
    .applySuggestion({
      documentId: BigInt(documentId),
      commentId: BigInt(commentId),
      replacement,
    })
    .catch((error) => {
      throw new Error(
        connectRawMessage(error) || "Failed to apply the suggestion.",
      );
    });
  return result.relativePath;
};
