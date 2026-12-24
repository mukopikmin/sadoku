import type { DocumentTag } from "./document";

export type DocumentFilter = {
  id: number;
  name: string;
  query: string;
  tags: DocumentTag[];
};

export type DocumentFilterCriteria = { query: string; tagIds: number[] };
