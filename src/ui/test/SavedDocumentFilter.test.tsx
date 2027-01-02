import { create, fromJson, toJson } from "@bufbuild/protobuf";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentTree } from "../components/DocumentTree";
import {
  DocumentFilterSchema,
  GetDocumentFilterResponseSchema,
  SaveDocumentFilterRequestSchema,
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

it("retries a save, reapplies it after remounting, and replaces the single saved filter", async () => {
  let saved: DocumentFilter | undefined;
  const writes = vi.fn();
  vi.stubGlobal("fetch", async (input: RequestInfo, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url.endsWith("/GetDocumentFilter")) {
      return Response.json(
        toJson(
          GetDocumentFilterResponseSchema,
          create(GetDocumentFilterResponseSchema, { filter: saved }),
        ),
      );
    }
    if (request.url.endsWith("/SaveDocumentFilter")) {
      const { query, tagIds } = fromJson(
        SaveDocumentFilterRequestSchema,
        await request.json(),
      );
      writes({ query, tagIds });
      if (writes.mock.calls.length === 1) {
        return Response.json(
          { code: "internal", message: "Save failed" },
          { status: 500 },
        );
      }
      saved = create(DocumentFilterSchema, {
        query,
        tags: tagIds
          .filter((tagId) => tagId === 17n)
          .map(() => ({ ...review, id: 17n })),
      });
      return Response.json({});
    }
    if (request.url.endsWith("/DeleteDocumentFilter")) {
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
  const clickReadyButton = async (name: string) => {
    const button = await screen.findByRole("button", { name });
    await waitFor(() => expect(button).toHaveProperty("disabled", false));
    fireEvent.click(button);
  };
  fireEvent.change(search(), { target: { value: " ./api " } });
  fireEvent.click(screen.getByRole("combobox", { name: "Search tags" }));
  fireEvent.click(await screen.findByRole("option", { name: "Review" }));
  await clickReadyButton("Save filter");
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Save failed",
  );
  expect(search()).toHaveProperty("value", " ./api ");
  await clickReadyButton("Save filter");
  await screen.findByRole("button", { name: "Apply saved filter" });
  expect(writes).toHaveBeenLastCalledWith({ query: "./api", tagIds: [17n] });

  cleanup();
  render(view);
  const tree = () => within(screen.getByRole("tree", { name: "Documents" }));
  expect(tree().getByRole("treeitem", { name: "two.md" })).toBeTruthy();
  expect(
    screen.queryByRole("menuitem", { name: "Replace saved filter" }),
  ).toBeNull();
  const actionsButton = await screen.findByRole("button", {
    name: "Saved filter actions",
  });
  actionsButton.focus();
  fireEvent.keyDown(actionsButton, { key: "ArrowDown" });
  expect(
    await screen.findByRole("menuitem", { name: "Replace saved filter" }),
  ).toHaveProperty("ariaDisabled", "true");
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  await clickReadyButton("Apply saved filter");
  expect(search()).toHaveProperty("value", "./api");
  expect(tree().getByRole("treeitem", { name: "one.md Review" })).toBeTruthy();
  expect(tree().queryByRole("treeitem", { name: "two.md" })).toBeNull();
  expect(
    tree().queryByRole("treeitem", { name: "guide.md Review" }),
  ).toBeNull();

  fireEvent.change(search(), { target: { value: "guide" } });
  await clickReadyButton("Saved filter actions");
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Replace saved filter" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(tree().getByRole("treeitem", { name: "two.md" })).toBeTruthy();
  await clickReadyButton("Apply saved filter");
  expect(writes).toHaveBeenLastCalledWith({ query: "guide", tagIds: [17n] });
  expect(
    tree().getByRole("treeitem", { name: "guide.md Review" }),
  ).toBeTruthy();
  expect(tree().queryByRole("treeitem", { name: "one.md Review" })).toBeNull();

  await clickReadyButton("Saved filter actions");
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Delete saved filter" }),
  );
  const confirmation = await screen.findByRole("alertdialog", {
    name: "Delete saved filter",
  });
  fireEvent.click(within(confirmation).getByRole("button", { name: "Delete" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Apply saved filter" }),
    ).toBeNull(),
  );
});
