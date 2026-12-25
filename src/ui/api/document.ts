import type { DocumentSummary, PreviewDocument } from "../models/document";
import { parseDocumentTag } from "./tags";
import { connectHttpStatus, connectRawMessage, previewClient } from "./connect";
import { previewPath } from "./basePath";

export const documentImageUrl = (documentId: number, reference: string) => {
  const query = new URLSearchParams({ path: reference });
  return previewPath(`/__sadoku/documents/${documentId}/image?${query}`);
};

export const parseGitHubHeadSha = (value: unknown): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^[a-f0-9]{40,64}$/.test(value)) {
    throw new Error("Invalid GitHub PR revision.");
  }
  return value;
};

export type DocumentSummaryResponse = DocumentSummary;
export type PreviewDocumentResponse = PreviewDocument;

export type CreateDocumentInput = {
  directory: string;
  filename: string;
  title: string;
};

export const createDocument = async (
  input: CreateDocumentInput,
): Promise<DocumentSummary> => {
  const document = await previewClient.createDocument(input).catch((error) => {
    throw new Error(connectRawMessage(error) || "Failed to create file.");
  });
  const id = Number(document.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !document.relativePath) {
    throw new Error("Invalid created document response.");
  }
  const { deleted, displayTitle, relativePath, tags, title } = document;
  return {
    deleted,
    displayTitle,
    id,
    relativePath,
    tags: tags.map(parseDocumentTag),
    title,
  };
};

export const loadDocuments = async (): Promise<DocumentSummary[]> => {
  const { documents } = await previewClient
    .listDocuments({ includeCommentProgress: true })
    .catch((error) => {
      throw new Error(`Failed to load documents: ${connectHttpStatus(error)}`);
    });
  return documents.map(({ commentProgress, ...document }) => {
    const summary: DocumentSummary = {
      ...document,
      id: Number(document.id),
      tags: document.tags.map(parseDocumentTag),
    };
    if (commentProgress) {
      const total = Number(commentProgress.total);
      const resolved = Number(commentProgress.resolved);
      if (
        !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(resolved) ||
        resolved > total
      ) {
        throw new Error("Invalid document comment progress.");
      }
      summary.commentProgress = { total, resolved };
    }
    return summary;
  });
};

export const reloadDocuments = async (): Promise<void> => {
  await previewClient.reloadDocuments({}).catch((error) => {
    throw new Error(connectRawMessage(error) || "Failed to reload documents.");
  });
};

export const loadPreviewDocument = async (
  documentId: number,
): Promise<PreviewDocument> => {
  const document = await previewClient
    .getDocument({
      documentId: BigInt(documentId),
      includeRevisionId: true,
    })
    .catch((error) => {
      throw new Error(`Failed to load Markdown: ${connectHttpStatus(error)}`);
    });
  if (document.revisionId !== undefined && document.revisionId <= 0n) {
    throw new Error("Invalid document revision ID.");
  }
  return {
    ...document,
    previousMarkdown: parsePreviousMarkdown(document.previousMarkdown),
    githubHeadSha: parseGitHubHeadSha(document.githubHeadSha),
    tags: Array.isArray(document.tags)
      ? document.tags.map(parseDocumentTag)
      : [],
  };
};

export const parsePreviousMarkdown = (value: unknown): string | undefined => {
  if (value === undefined || typeof value === "string") return value;
  throw new Error("Invalid previous Markdown revision.");
};

export const updateDocumentTitle = async (
  documentId: number,
  title: string,
): Promise<void> => {
  await previewClient
    .updateDocumentTitle({
      documentId: BigInt(documentId),
      title,
    })
    .catch((error) => {
      throw new Error(connectRawMessage(error) || "Failed to save title.");
    });
};
