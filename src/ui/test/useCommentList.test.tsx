import { afterEach, expect, it, vi } from "vitest";
import { useCommentList } from "../pages/comments/useCommentList";
import { createComment, createCommentActions } from "./commentFixtures";
import { act, cleanup, renderHook, waitFor } from "./domTestUtils";
import { deferred } from "./hookTestUtils";
afterEach(cleanup);
const comments = [
  createComment(),
  createComment({ id: 2, state: "stale" }),
  createComment({ id: 3, state: "resolved" }),
];

it("clears bulk selection when a filter adds visible comments", () => {
  const { result } = renderHook(() =>
    useCommentList(comments, createCommentActions()),
  );
  act(() => result.current.bulk.toggleAll());
  expect(result.current.bulk.selectedIds).toEqual([1, 2]);
  act(() => result.current.selectFilter("resolved"));
  expect(result.current.commentFilter.visibleComments).toEqual(comments);
  expect(result.current.bulk.selectedIds).toEqual([]);
});

it("blocks filter changes during resolve and unlocks them after completion", async () => {
  const request = deferred<void>();
  const actions = createCommentActions({
    onResolveComment: vi.fn(() => request.promise),
  });
  const { result } = renderHook(() => useCommentList(comments, actions));
  act(() => result.current.bulk.toggle(1));
  let completion!: Promise<boolean>;
  act(() => {
    completion = result.current.bulk.run("resolve");
  });
  act(() => result.current.selectFilter("resolved"));
  expect(result.current.commentFilter.selectedFilters).toEqual([
    "active",
    "stale",
  ]);
  expect(result.current.bulk.selectedIds).toEqual([1]);
  await act(async () => {
    request.resolve();
    await completion;
  });
  act(() => result.current.selectFilter("resolved"));
  expect(result.current.commentFilter.selectedFilters).toEqual([
    "active",
    "stale",
    "resolved",
  ]);
});

it("only resolves or reopens eligible selected comments in the unfiltered list", async () => {
  const actions = createCommentActions({
    onResolveComment: vi.fn(async () => {}),
    onReopenComment: vi.fn(async () => {}),
  });
  const { result } = renderHook(() => useCommentList(comments, actions));
  act(() => result.current.selectFilter("resolved"));
  act(() => result.current.bulk.toggleAll());
  expect(result.current.canResolve).toBe(true);
  expect(result.current.canReopen).toBe(true);
  await act(async () => {
    await result.current.bulk.run("resolve");
  });
  expect(vi.mocked(actions.onResolveComment).mock.calls).toEqual([[1], [2]]);
  expect(result.current.bulk.selectedIds).toEqual([3]);
  await act(async () => {
    await result.current.bulk.run("reopen");
  });
  expect(vi.mocked(actions.onReopenComment).mock.calls).toEqual([[3]]);
  expect(result.current.bulk.selectedIds).toEqual([]);
});

it("locks filter changes during confirmation/deletion, and continues after partial failure", async () => {
  const actions = createCommentActions({
    onDeleteComment: vi.fn(async () => {}),
  });
  const request = deferred<void>();
  vi.mocked(actions.onDeleteComment)
    .mockReturnValueOnce(request.promise)
    .mockRejectedValueOnce(new Error("Failed"));
  const { result } = renderHook(() => useCommentList(comments, actions));
  act(() => result.current.bulk.toggleAll());
  act(() => result.current.setConfirmation("delete"));
  act(() => {
    result.current.selectFilter("resolved");
    result.current.selectFilter("stale");
  });
  expect(result.current.commentFilter.selectedFilters).toEqual([
    "active",
    "stale",
  ]);
  let completion!: Promise<void>;
  act(() => {
    completion = result.current.confirm();
    result.current.setConfirmation(null);
  });
  expect(result.current.confirmation?.operation).toBe("delete");
  expect(result.current.bulk.state).toEqual({
    status: "pending",
    operation: "delete",
  });
  await act(async () => {
    request.resolve();
    await completion;
  });
  await waitFor(() => expect(result.current.confirmation).toBeNull());
  expect(result.current.bulk.state.status).toBe("error");
  expect(result.current.bulk.selectedIds).toEqual([2]);
});

it("requires a new export preview after the selected comment or PR revision changes", async () => {
  const onExportComment = vi.fn(async () => ({
    state: "pending" as const,
    url: "https://github.com/owner/repo/pull/1/files",
  }));
  const actions = createCommentActions({ onExportComment });
  const original = createComment({ body: "Original text" });
  const updated = createComment({ body: "Updated text" });
  const { result, rerender } = renderHook(
    ({ comment, head }) => useCommentList([comment], actions, head),
    { initialProps: { comment: original, head: "a".repeat(40) } },
  );
  act(() => result.current.bulk.toggle(1));
  act(() => result.current.setConfirmation("export"));
  expect(result.current.exportChanged).toBe(false);

  rerender({ comment: updated, head: "a".repeat(40) });
  expect(result.current.exportChanged).toBe(true);
  expect(result.current.confirmation).toMatchObject({ comments: [original] });
  await act(() => result.current.confirm());
  expect(onExportComment).not.toHaveBeenCalled();

  rerender({ comment: original, head: "b".repeat(40) });
  expect(result.current.exportChanged).toBe(true);
  await act(() => result.current.confirm());
  expect(onExportComment).not.toHaveBeenCalled();

  act(() => result.current.setConfirmation(null));
  act(() => result.current.setConfirmation("export"));
  await act(() => result.current.confirm());
  expect(onExportComment).toHaveBeenCalledExactlyOnceWith(1);
});
