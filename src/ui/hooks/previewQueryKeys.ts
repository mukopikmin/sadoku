import type { InstructionScope } from "../models/instruction";

export const documentsQueryKey = ["documents"] as const;
export const directoryStatusQueryKey = ["directory-status"] as const;
export const previewDocumentsQueryKey = ["preview-document"] as const;
export const previewDocumentQueryKey = (documentId?: number) =>
  [...previewDocumentsQueryKey, documentId] as const;
export const documentRevisionsQueryKey = (documentId: number) =>
  ["document-revisions", documentId] as const;
export const documentSyncHistoryQueryKey = (documentId: number) =>
  ["document-sync-history", documentId] as const;
export const documentRevisionQueryKey = (
  documentId: number,
  revisionId?: number,
) => ["document-revision", documentId, revisionId] as const;
export const allCommentsQueryKey = ["comments"] as const;
export const documentCommentsQueryKey = allCommentsQueryKey;
export const commentsQueryKey = (documentId?: number) =>
  [...allCommentsQueryKey, documentId] as const;
export const tableLayoutsQueryKey = (
  documentId: number | undefined,
  markdown: string,
  documentPath?: string,
) => ["table-layouts", documentId, markdown, documentPath] as const;
export const instructionsQueryKey = (scope?: InstructionScope) =>
  ["instructions", scope] as const;
export const tagsQueryKey = ["tags"] as const;
export const documentFilterQueryKey = ["document-filter"] as const;
export const memoriesQueryKey = (documentId?: number) =>
  ["memories", documentId] as const;
