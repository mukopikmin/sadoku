import { deferred } from "./hookTestUtils";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Comment } from "../models/comment";
import {
  commentsQueryKey,
  documentsQueryKey,
  previewDocumentQueryKey,
} from "../hooks/previewQueryKeys";
import { useCommentActions, useCommentsQuery } from "../hooks/useComments";
import { createPreviewQueryClient } from "../queryClient";
import { act, cleanup, renderHook, waitFor } from "./domTestUtils";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const createComment = (overrides: Partial<Comment> = {}): Comment => ({
  body: "Original comment.",
  author: { type: "human" },
  createdAt: "2026-06-05T00:00:00.000Z",
  endLine: 3,
  id: 1,
  originalEndLine: 3,
  originalStartLine: 3,
  state: "active",
  startLine: 3,
  updatedAt: "2026-06-05T00:00:00.000Z",
  ...overrides,
});

describe("comment hooks", () => {
  it("waits for a document ID before loading comments", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ comments: [], filePath: "/tmp/example.md" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const queryClient = createPreviewQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const initialProps: { documentId?: number } = {};
    const { result, rerender } = renderHook(
      ({ documentId }) => useCommentsQuery(documentId),
      { initialProps, wrapper },
    );

    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchMock).not.toHaveBeenCalled();

    rerender({ documentId: 42 });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shares one comments request across query consumers", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        Response.json({
          comments: [],
          filePath: "/tmp/example.md",
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const queryClient = createPreviewQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const first = renderHook(() => useCommentsQuery(42), { wrapper });
    const second = renderHook(() => useCommentsQuery(42), { wrapper });

    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
      expect(second.result.current.isSuccess).toBe(true);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("updates the shared comments cache from mutation responses", async () => {
    const queryClient = createPreviewQueryClient();
    queryClient.setQueryData(commentsQueryKey(42), {
      comments: [createComment()],
      filePath: "/tmp/example.md",
    });
    queryClient.setQueryData(documentsQueryKey, []);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (
          url === "/__sadoku/documents/42/comments" &&
          init?.method === "POST"
        ) {
          return Promise.resolve(Response.json(createComment({ id: 2 })));
        }
        if (
          url === "/__sadoku/documents/42/comments/1" &&
          init?.method === "PUT"
        ) {
          return Promise.resolve(
            Response.json(
              createComment({
                body: "Updated comment.",
              }),
            ),
          );
        }
        if (
          url === "/__sadoku/documents/42/comments/1" &&
          init?.method === "DELETE"
        ) {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (url === "/__sadoku/documents/42/comments/1/resolve") {
          return Promise.resolve(
            Response.json({ ...createComment(), resolved: true }),
          );
        }
        if (url === "/__sadoku/documents/42/comments/1/reopen") {
          return Promise.resolve(Response.json(createComment()));
        }
        return Promise.resolve(new Response("Not found.", { status: 404 }));
      }),
    );
    const { result } = renderHook(() => useCommentActions(42), { wrapper });

    await act(() => result.current.onCreateComment(3, "New comment.", 3));
    expect(invalidate).toHaveBeenCalledExactlyOnceWith({
      queryKey: documentsQueryKey,
    });
    expect(
      queryClient
        .getQueryData<{ comments: Comment[] }>(commentsQueryKey(42))
        ?.comments.map((comment) => comment.id),
    ).toEqual([1, 2]);

    await act(() => result.current.onUpdateComment(1, "Updated comment."));
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(
      queryClient.getQueryData<{ comments: Comment[] }>(commentsQueryKey(42))
        ?.comments[0].body,
    ).toBe("Updated comment.");

    await act(() => result.current.onResolveComment(1));
    expect(
      queryClient.getQueryData<{ comments: Comment[] }>(commentsQueryKey(42))
        ?.comments[0].state,
    ).toBe("resolved");
    expect(invalidate).toHaveBeenNthCalledWith(2, {
      queryKey: documentsQueryKey,
    });
    await act(() => result.current.onReopenComment(1));
    expect(
      queryClient.getQueryData<{ comments: Comment[] }>(commentsQueryKey(42))
        ?.comments[0].state,
    ).toBe("active");
    expect(invalidate).toHaveBeenNthCalledWith(3, {
      queryKey: documentsQueryKey,
    });
    await act(() => result.current.onDeleteComment(1));
    expect(invalidate).toHaveBeenNthCalledWith(4, {
      queryKey: documentsQueryKey,
    });
    expect(
      queryClient
        .getQueryData<{ comments: Comment[] }>(commentsQueryKey(42))
        ?.comments.map((comment) => comment.id),
    ).toEqual([2]);
  });

  it("leaves cached comments unchanged when a mutation fails", async () => {
    const comment = createComment();
    const queryClient = createPreviewQueryClient();
    queryClient.setQueryData(commentsQueryKey(42), {
      comments: [comment],
      filePath: "/tmp/example.md",
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("Failed.", { status: 500 }))),
    );
    const { result } = renderHook(() => useCommentActions(42), { wrapper });

    await expect(
      act(() => result.current.onUpdateComment(1, "Rejected update.")),
    ).rejects.toThrow("Failed to update comment: 500");
    expect(
      queryClient.getQueryData<{ comments: Comment[] }>(commentsQueryKey(42))
        ?.comments,
    ).toEqual([comment]);
  });

  it("binds an in-flight mutation response to its starting document cache", async () => {
    const queryClient = createPreviewQueryClient();
    queryClient.setQueryData(commentsQueryKey(1), {
      comments: [createComment()],
      filePath: "/tmp/a.md",
    });
    queryClient.setQueryData(commentsQueryKey(2), {
      comments: [createComment({ body: "Document B" })],
      filePath: "/tmp/b.md",
    });
    let release!: () => void;
    const responseReady = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await responseReady;
        return Response.json(createComment({ body: "Updated A" }));
      }),
    );
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ documentId }) => useCommentActions(documentId),
      { initialProps: { documentId: 1 }, wrapper },
    );
    const mutation = result.current.onUpdateComment(1, "Updated A");
    rerender({ documentId: 2 });
    release();
    await act(() => mutation);

    expect(
      queryClient.getQueryData<{ comments: Comment[] }>(commentsQueryKey(1))
        ?.comments[0].body,
    ).toBe("Updated A");
    expect(
      queryClient.getQueryData<{ comments: Comment[] }>(commentsQueryKey(2))
        ?.comments[0].body,
    ).toBe("Document B");
  });
});

it("enables GitHub export only when preview and comments share a revision and never retries failures", async () => {
  const { previewDocumentQueryKey } = await import("../hooks/previewQueryKeys");
  const queryClient = createPreviewQueryClient();
  const sha = "a".repeat(40);
  queryClient.setQueryData(previewDocumentQueryKey(42), {
    githubHeadSha: sha,
    markdown: "line",
  });
  queryClient.setQueryData(commentsQueryKey(42), {
    githubHeadSha: "b".repeat(40),
    comments: [createComment()],
    filePath: "source",
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const fetchMock = vi.fn(async () =>
    Response.json({ error: { code: "export_out_of_sync" } }, { status: 409 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const hook = renderHook(() => useCommentActions(42), { wrapper });
  expect(hook.result.current.onExportComment).toBeUndefined();
  act(() =>
    queryClient.setQueryData(commentsQueryKey(42), {
      githubHeadSha: sha,
      comments: [createComment()],
      filePath: "source",
    }),
  );
  await waitFor(() =>
    expect(hook.result.current.onExportComment).toBeTypeOf("function"),
  );
  await act(async () => {
    await expect(hook.result.current.onExportComment!(1)).rejects.toThrow(
      "The preview or comment is out of sync",
    );
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    "/__sadoku/documents/42/comments/1/github",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        headSha: sha,
        displayedMarkdown: "line",
        createdAt: "2026-06-05T00:00:00.000Z",
        body: "Original comment.",
        startLine: 3,
        endLine: 3,
      }),
    }),
  );
});

it("submits the displayed revision and refreshes the preview and comments on conflict", async () => {
  const queryClient = createPreviewQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const saved = { comments: [createComment()], filePath: "doc.md" };
  queryClient.setQueryData(commentsQueryKey(42), saved);
  queryClient.setQueryData(previewDocumentQueryKey(42), {
    markdown: "Displayed",
    revisionId: 21n,
  });
  let posted: unknown;
  let previewRequest: unknown;
  let commentsReloaded = false;
  vi.stubGlobal(
    "__sadokuConnectTestFetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/CreateComment")) {
        posted = await new Request(input, init).json();
        return Response.json(
          { code: "aborted", message: "changed" },
          { status: 409 },
        );
      }
      if (String(input).endsWith("/ListComments")) {
        commentsReloaded = true;
        return Response.json(saved);
      }
      previewRequest = await new Request(input, init).json();
      return Response.json({ markdown: "new", revisionId: "22" });
    },
  );
  const { result } = renderHook(() => useCommentActions(42, 21n), {
    wrapper,
  });
  await act(async () => {
    await expect(result.current.onCreateComment(1, "Draft", 1)).rejects.toThrow(
      "The document changed",
    );
  });
  expect(posted).not.toHaveProperty("expectedMarkdown");
  expect(posted).toMatchObject({
    documentId: "42",
    expectedRevisionId: "21",
    startLine: 1,
    endLine: 1,
  });
  await waitFor(() => {
    expect(previewRequest).toMatchObject({ includeRevisionId: true });
    expect(queryClient.getQueryData(previewDocumentQueryKey(42))).toMatchObject(
      {
        markdown: "new",
        revisionId: 22n,
      },
    );
    expect(commentsReloaded).toBe(true);
  });
});

it("keeps one comment when a reload finds it before the create response arrives", async () => {
  const client = createPreviewQueryClient();
  const key = commentsQueryKey(42);
  const created = createComment({ id: 2 });
  client.setQueryData(key, { filePath: "example.md", comments: [] });
  const post = deferred<Response>();
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== "/__sadoku/documents/42/comments") {
      return Promise.resolve(new Response(null, { status: 404 }));
    }
    if (init?.method === "POST") return post.promise;
    return Promise.resolve(
      Response.json({ filePath: "example.md", comments: [created] }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useCommentActions(42), { wrapper });
  await act(async () => {
    const submitted = result.current.onCreateComment(3, "New comment", 3);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/__sadoku/documents/42/comments",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await client.invalidateQueries({ queryKey: key });
    post.resolve(Response.json(created));
    await submitted;
  });
  expect(
    client
      .getQueryData<{ comments: Comment[] }>(key)
      ?.comments.map((comment) => comment.id),
  ).toEqual([2]);
});
