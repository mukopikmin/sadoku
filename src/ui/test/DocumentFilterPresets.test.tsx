import { create, fromJson, toJson } from "@bufbuild/protobuf";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentTree } from "../components/DocumentTree";
import {
  DeleteDocumentFilterRequestSchema,
  DocumentFilterSchema,
  ListDocumentFiltersResponseSchema,
  SaveDocumentFilterRequestSchema,
  SaveDocumentFilterResponseSchema,
  type DocumentFilter,
} from "../gen/sadoku/preview/v1/preview_pb";
import type { DocumentSummary } from "../models/document";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";

const review = { id: 17, name: "Review", backgroundColor: "#123456" };
const documents: DocumentSummary[] = [
  {
    id: 1,
    relativePath: "api/one.md",
    title: "One",
    tags: [review],
    deleted: false,
  },
  { id: 2, relativePath: "api/two.md", title: "Two", tags: [], deleted: false },
  {
    id: 3,
    relativePath: "guide.md",
    title: "Guide",
    tags: [review],
    deleted: false,
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("saves a search and tags, retries a failure, and reapplies the preset after remounting", async () => {
  let saved: DocumentFilter | undefined;
  const writes = vi.fn();
  vi.stubGlobal("fetch", async (input: RequestInfo, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url.endsWith("/ListDocumentFilters")) {
      return Response.json(
        toJson(
          ListDocumentFiltersResponseSchema,
          create(ListDocumentFiltersResponseSchema, {
            filters: saved ? [saved] : [],
          }),
        ),
      );
    }
    if (request.url.endsWith("/SaveDocumentFilter")) {
      const { id, name, query, tagIds } = fromJson(
        SaveDocumentFilterRequestSchema,
        await request.json(),
      );
      writes({ id, name, query, tagIds });
      if (writes.mock.calls.length === 1) {
        return Response.json(
          { code: "internal", message: "Save failed" },
          { status: 500 },
        );
      }
      saved = create(DocumentFilterSchema, {
        id: id ?? 42n,
        name,
        query,
        tags: tagIds
          .filter((tagId) => tagId === 17n)
          .map(() => ({ ...review, id: 17n })),
      });
      return Response.json(
        toJson(
          SaveDocumentFilterResponseSchema,
          create(SaveDocumentFilterResponseSchema, { id: saved.id }),
        ),
      );
    }
    if (request.url.endsWith("/DeleteDocumentFilter")) {
      const { id } = fromJson(
        DeleteDocumentFilterRequestSchema,
        await request.json(),
      );
      if (id !== saved?.id) throw new Error("Unexpected filter ID");
      saved = undefined;
      return Response.json({});
    }
    throw new Error(`Unexpected request: ${request.url}`);
  });

  const view = (
    <DocumentTree documents={documents} onSelectDocument={vi.fn()} />
  );
  render(view);
  const search = () =>
    screen.getByRole("searchbox", { name: "Search documents" });
  fireEvent.change(search(), { target: { value: " ./api " } });
  fireEvent.click(screen.getByRole("combobox", { name: "Search tags" }));
  fireEvent.click(await screen.findByRole("option", { name: "Review" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save filter…" }));
  const name = await screen.findByRole("textbox", { name: "Filter name" });
  fireEvent.change(name, { target: { value: "API review" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Save failed",
  );
  expect(name).toHaveProperty("value", "API review");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes).toHaveBeenLastCalledWith({
    id: undefined,
    name: "API review",
    query: "./api",
    tagIds: [17n],
  });

  cleanup();
  render(view);
  const tree = () => within(screen.getByRole("tree", { name: "Documents" }));
  expect(tree().getByRole("treeitem", { name: "two.md" })).toBeTruthy();
  fireEvent.change(
    await screen.findByRole("combobox", { name: "Saved filters" }),
    { target: { value: "42" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(search()).toHaveProperty("value", "./api");
  expect(tree().getByRole("treeitem", { name: "one.md Review" })).toBeTruthy();
  expect(tree().queryByRole("treeitem", { name: "two.md" })).toBeNull();
  expect(
    tree().queryByRole("treeitem", { name: "guide.md Review" }),
  ).toBeNull();

  fireEvent.change(search(), { target: { value: "guide" } });
  fireEvent.click(screen.getByRole("button", { name: "Update…" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes).toHaveBeenLastCalledWith({
    id: 42n,
    name: "API review",
    query: "guide",
    tagIds: [17n],
  });
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(tree().getByRole("treeitem", { name: "two.md" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(
    tree().getByRole("treeitem", { name: "guide.md Review" }),
  ).toBeTruthy();
  expect(tree().queryByRole("treeitem", { name: "one.md Review" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
  const confirmation = await screen.findByRole("alertdialog", {
    name: "Delete saved filter",
  });
  fireEvent.click(within(confirmation).getByRole("button", { name: "Delete" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("combobox", { name: "Saved filters" }),
    ).toBeNull(),
  );
});
