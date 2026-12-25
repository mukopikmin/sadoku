import type { DocumentTag } from "./document";

export type DocumentFilter = {
  query: string;
  tags: DocumentTag[];
};

export type DocumentFilterCriteria = { query: string; tagIds: number[] };
