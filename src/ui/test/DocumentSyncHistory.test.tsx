import { create, toJson } from "@bufbuild/protobuf";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentActionBar } from "../components/DocumentActionBar";
import { ListDocumentSyncHistoryResponseSchema } from "../gen/sadoku/preview/v1/preview_pb";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";

const syncedAt = "2026-12-15T01:00:00.000Z";
const currentURL = "https://example.org/current";
const earlierURL = "https://example.org/earlier";

const page = (events: { id: bigint; url: string }[], nextBeforeId = 0n) =>
  Response.json(
    toJson(
      ListDocumentSyncHistoryResponseSchema,
      create(ListDocumentSyncHistoryResponseSchema, {
        events: events.map((event) => ({ ...event, syncedAt })),
        nextBeforeId,
      }),
    ),
  );

const actionBar = (documentId: number) => (
  <DocumentActionBar
    documentId={documentId}
    markdown=""
    memoryCount={0}
    onOpenInstructions={() => {}}
    onOpenMemories={() => {}}
    onOpenRevisions={() => {}}
    staleComments={[]}
  />
);

const openHistory = () => {
  fireEvent.click(screen.getByRole("button", { name: "Sync history" }));
  return screen.findByRole("dialog", { name: "Sync history" });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("loads history from the action bar and keeps the current page when loading older syncs fails", async () => {
  let olderRequests = 0;
  const fetchHistory = vi.fn(async (input, init) => {
    const request = new Request(input, init);
    expect(request.url).toMatch(/\/ListDocumentSyncHistory$/);
    const body = await request.json();
    expect(body.documentId).toBe("7");
    if (body.beforeId === undefined)
      return page([{ id: 3n, url: currentURL }], 3n);
    expect(body.beforeId).toBe("3");
    if (olderRequests++ === 0) {
      return Response.json(
        { code: "unavailable", message: "Busy" },
        { status: 503 },
      );
    }
    return page([{ id: 2n, url: earlierURL }]);
  });
  vi.stubGlobal("fetch", fetchHistory);
  render(actionBar(7));
  expect(fetchHistory).not.toHaveBeenCalled();

  const dialog = within(await openHistory());
  const newest = await dialog.findByRole("link", { name: currentURL });
  expect(newest.getAttribute("href")).toBe(currentURL);
  expect(dialog.getByRole("listitem").querySelector("time")?.dateTime).toBe(
    syncedAt,
  );
  fireEvent.click(dialog.getByRole("button", { name: "Load older syncs" }));
  expect(await dialog.findByRole("alert")).toHaveProperty(
    "textContent",
    "Could not load older syncs.",
  );
  expect(dialog.getByRole("link", { name: currentURL })).toBe(newest);
  fireEvent.click(dialog.getByRole("button", { name: "Load older syncs" }));
  await dialog.findByRole("link", { name: earlierURL });
  expect(dialog.getAllByRole("link").map((link) => link.textContent)).toEqual([
    currentURL,
    earlierURL,
  ]);
  expect(dialog.queryByRole("button", { name: "Load older syncs" })).toBeNull();
});

it("rejects unsafe destination links and refreshes a previously empty history on reopen", async () => {
  const fetchHistory = vi
    .fn()
    .mockImplementationOnce(() =>
      page([{ id: 1n, url: "javascript:alert(1)" }]),
    )
    .mockImplementationOnce(() => page([]))
    .mockImplementationOnce(() => page([{ id: 2n, url: currentURL }]));
  vi.stubGlobal("fetch", fetchHistory);
  render(actionBar(7));

  let dialog = within(await openHistory());
  expect(await dialog.findByRole("alert")).toHaveProperty(
    "textContent",
    "Could not load sync history.",
  );
  expect(dialog.queryByRole("link")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Retry" }));
  await dialog.findByText("No sync history yet.");
  fireEvent.click(dialog.getByRole("button", { name: "Close sync history" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Sync history" })).toBeNull(),
  );

  dialog = within(await openHistory());
  await dialog.findByRole("link", { name: currentURL });
  expect(fetchHistory).toHaveBeenCalledTimes(3);
});
