import type { DocumentTag } from "./document";

export type TagReference = { id: number } | { name: string };

export const tagNameError = (name: string): string | undefined => {
  const value = name.trim();
  if (!value) return "Tag name must not be empty.";
  if (/\p{Cc}/u.test(value))
    return "Tag names cannot contain line breaks or control characters.";
  if ([...value].length > 50)
    return "Tag names can contain at most 50 characters.";
};

export const isTagBackgroundColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);

export const appendDocumentTag = (
  tags: readonly DocumentTag[],
  reference: TagReference,
): { tags: TagReference[] } | { message: string } => {
  if (
    tags.some((tag) =>
      "id" in reference ? tag.id === reference.id : tag.name === reference.name,
    )
  )
    return { message: "This tag has already been added." };
  if (tags.length >= 20)
    return { message: "A document can have at most 20 tags." };
  return { tags: [...tags.map(({ id }) => ({ id })), reference] };
};
