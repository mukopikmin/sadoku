import "@testing-library/jest-dom/vitest";
import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import {
  act,
  cleanup,
  createComment,
  createCommentActions,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewClient } from "../api/connect";
import {
  CommentsDocumentSchema,
  ExportCommentToGitHubResponseSchema,
  GetDocumentResponseSchema,
} from "../gen/sadoku/preview/v1/preview_pb";
import { CommentList, CommentListPage } from "../pages/comments/CommentList";
import { deferred } from "./hookTestUtils";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const getBulkButton = (name: string) =>
  within(screen.getByRole("group", { name: "Bulk comment actions" })).getByRole(
    "button",
    { name },
  );

const getFilterCheckbox = (name: string) =>
  within(screen.getByRole("group", { name: "Comment filters" })).getByRole(
    "checkbox",
    { name },
  );

const toggleFilter = async (name: string) => {
  const input = getFilterCheckbox(name) as HTMLInputElement;
  const checked = input.checked;
  await act(async () => {
    fireEvent.click(input);
  });
  expect(input.checked).toBe(!checked);
};

describe("CommentList", () => {
  it("opens located comments and leaves unavailable targets as plain labels", async () => {
    const onOpenComment = vi.fn();
    render(
      <CommentList
        actions={createCommentActions()}
        onOpenComment={onOpenComment}
        comments={[
          createComment({
            id: 1,
            currentSource: { state: "available", text: "Body" },
          }),
          createComment({
            id: 2,
            state: "stale",
            currentSource: { state: "unavailable" },
          }),
          createComment({ id: 3, currentSource: { state: "deleted" } }),
          createComment({
            id: 4,
            state: "resolved",
            currentSource: { state: "available", text: "Body" },
          }),
        ]}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Open comment 1 in document: Line 3",
      }),
    );
    expect(onOpenComment).toHaveBeenCalledWith(1);
    expect(
      screen.getAllByRole("button", { name: /Open comment .* in document/ }),
    ).toHaveLength(1);
    await toggleFilter("Resolved");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Open comment 4 in document: Line 3",
      }),
    );
    expect(onOpenComment).toHaveBeenCalledWith(4);
  });

  it("renders hook filter state and connects checkbox changes to the list", async () => {
    render(
      <CommentList
        actions={createCommentActions()}
        comments={[
          createComment({ body: "Active comment." }),
          createComment({ id: 2, state: "stale", body: "Stale comment." }),
          createComment({
            id: 3,
            state: "resolved",
            body: "Resolved comment.",
          }),
        ]}
      />,
    );
    expect(getFilterCheckbox("Active")).toBeChecked();
    expect(getFilterCheckbox("Stale")).toBeChecked();
    expect(getFilterCheckbox("Resolved")).not.toBeChecked();
    const filters = within(
      screen.getByRole("group", { name: "Comment filters" }),
    );
    expect(filters.queryByText(/^\d+$/)).not.toBeInTheDocument();
    expect(screen.queryByText("Resolved comment.")).toBeNull();
    expect(screen.getByText("2 remaining")).toBeInTheDocument();
    const progress = screen.getByRole("progressbar", {
      name: "Comment resolution",
    });
    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "1 of 3 threads resolved",
    );
    await toggleFilter("Resolved");
    expect(await screen.findByText("Resolved comment.")).toBeInTheDocument();
    expect(getFilterCheckbox("Resolved")).toBeChecked();
    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "1 of 3 threads resolved",
    );
  });

  it("locks controls during bulk actions and keeps failed comments selected", async () => {
    let reject!: (error: Error) => void;
    const pending = new Promise<void>(
      (_resolve, rejectPromise) => (reject = rejectPromise),
    );
    render(
      <CommentList
        actions={createCommentActions({
          onResolveComment: async (id) =>
            id === 1 ? await pending : undefined,
        })}
        comments={[createComment(), createComment({ id: 2 })]}
      />,
    );
    for (const action of ["Resolve", "Delete"]) {
      const button = getBulkButton(action);
      expect(button).toHaveTextContent(new RegExp(`^${action}$`));
      expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("2 selected"),
    );
    fireEvent.click(getBulkButton("Resolve"));
    for (const checkbox of screen.getAllByRole("checkbox")) {
      expect(checkbox).toBeDisabled();
    }
    for (const button of screen.getAllByRole("button")) {
      expect(button).toBeDisabled();
    }
    expect(getFilterCheckbox("Resolved")).toBeDisabled();
    await act(async () => reject(new Error("Connection lost.")));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not resolve 1 of 2 selected comments. Connection lost.",
    );
    expect(
      screen.getByRole("checkbox", { name: /Select comment 1:/ }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /Select comment 2:/ }),
    ).not.toBeChecked();
    expect(getBulkButton("Resolve")).toBeEnabled();
  });

  it("selects comments within the current filter and reopens selected comments", async () => {
    const onReopenComment = vi.fn().mockResolvedValue(undefined);
    render(
      <CommentList
        actions={createCommentActions({ onReopenComment })}
        comments={[
          createComment(),
          createComment({ id: 2, state: "stale" }),
          createComment({ id: 3, state: "resolved" }),
        ]}
      />,
    );
    expect(getBulkButton("Resolve")).toBeDisabled();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Select comment 1:/ }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: "Select all" }),
      ).toBePartiallyChecked(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("1 selected");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("2 selected"),
    );

    await toggleFilter("Resolved");
    expect(screen.getByRole("status")).toHaveTextContent("0 selected");
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Select comment 3:/ }),
    );
    await waitFor(() => expect(getBulkButton("Reopen")).toBeEnabled());
    fireEvent.click(getBulkButton("Reopen"));
    await waitFor(() => expect(onReopenComment.mock.calls).toEqual([[3]]));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("0 selected"),
    );
  });

  it("confirms bulk deletion including replies and allows cancellation", async () => {
    const onDeleteComment = vi.fn().mockResolvedValue(undefined);
    render(
      <CommentList
        actions={createCommentActions({ onDeleteComment })}
        comments={[
          createComment(),
          createComment({ id: 2 }),
          createComment({ id: 3, state: "stale" }),
        ]}
      />,
    );
    await toggleFilter("Stale");
    const filterButtons = screen.getAllByRole("checkbox", {
      name: /^(Active|Stale|Resolved)$/,
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("2 selected"),
    );
    fireEvent.click(getBulkButton("Delete"));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete selected comments?",
    });
    expect(dialog).toHaveTextContent(
      "Delete 2 selected comments and their replies?",
    );
    expect(onDeleteComment).not.toHaveBeenCalled();
    for (const button of filterButtons) expect(button).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onDeleteComment).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("2 selected");

    fireEvent.click(getBulkButton("Delete"));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    await waitFor(() => expect(onDeleteComment.mock.calls).toEqual([[1], [2]]));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("resolves only filtered comments through the API and updates the summary count", async () => {
    const comments = [
      createComment(),
      { ...createComment({ id: 2 }), stale: true },
      createComment({ id: 3 }),
    ];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = String(input);
        if (path === "/__sadoku/documents/42/comments") {
          return Response.json({ filePath: "/tmp/example.md", comments });
        }
        const match = path.match(/\/comments\/(\d+)\/resolve$/);
        if (match && init?.method === "POST") {
          return Response.json({
            ...comments[Number(match[1]) - 1],
            resolved: true,
          });
        }
        return new Response("Not found.", { status: 404 });
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<CommentListPage documentId={42} />);
    await screen.findByRole("checkbox", { name: "Stale" });
    expect(
      screen.queryByRole("button", { name: "Save to GitHub review" }),
    ).toBeNull();
    await toggleFilter("Stale");
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select all" }),
    );
    await waitFor(() => expect(getBulkButton("Resolve")).toBeEnabled());
    fireEvent.click(getBulkButton("Resolve"));
    expect(
      await screen.findByText("No active unresolved comments."),
    ).toBeInTheDocument();
    expect(screen.getByText("Showing 0 of 3 comments")).toBeInTheDocument();
    await toggleFilter("Resolved");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByRole("status")).toHaveTextContent("0 selected");
    const mutations = fetchMock.mock.calls.filter(
      ([, init]) => init?.method === "POST",
    );
    expect(mutations.map(([path]) => path)).toEqual([
      "/__sadoku/documents/42/comments/1/resolve",
      "/__sadoku/documents/42/comments/3/resolve",
    ]);
  });

  it("previews selected GitHub comments, saves them in sequence, and retries only failures", async () => {
    const githubHeadSha = "a".repeat(40);
    const pullRequestUrl = "https://github.com/owner/repo/pull/9";
    const relativePath = "docs/guide.md";
    const markdown = "# Guide\n\nFirst\nSecond\nThird\nFourth\n";
    const createdAt = "2026-06-05T00:00:00.000Z";
    const commentDefaults = {
      author: { type: "human" },
      createdAt,
      updatedAt: createdAt,
      startLine: 3,
      endLine: 3,
      originalStartLine: 3,
      originalEndLine: 3,
    };
    const comments = create(CommentsDocumentSchema, {
      githubHeadSha,
      filePath: relativePath,
      comments: [
        { body: "First comment." },
        { body: "Second comment.", startLine: 4, endLine: 5 },
        { body: "Third comment.", startLine: 6, endLine: 6 },
        { body: "Bot comment.", author: { type: "bot" } },
        { body: "Stale comment.", stale: true },
      ].map((comment, index) => ({
        ...commentDefaults,
        ...comment,
        id: BigInt(index + 1),
      })),
    });
    const pendingReview = create(ExportCommentToGitHubResponseSchema, {
      state: "pending",
      url: `${pullRequestUrl}/files`,
    });
    const submittedComment = create(ExportCommentToGitHubResponseSchema, {
      state: "submitted",
      url: `${pullRequestUrl}#discussion_r123`,
    });
    const firstSave = deferred<typeof pendingReview>();
    vi.spyOn(previewClient, "getDocument").mockResolvedValue(
      create(GetDocumentResponseSchema, { githubHeadSha, markdown }),
    );
    vi.spyOn(previewClient, "listComments").mockResolvedValue(comments);
    const saveComment = vi
      .spyOn(previewClient, "exportCommentToGitHub")
      .mockReturnValueOnce(firstSave.promise)
      .mockRejectedValueOnce(
        new ConnectError(
          JSON.stringify({ error: { code: "export_outside_diff" } }),
          Code.InvalidArgument,
        ),
      )
      .mockResolvedValueOnce(submittedComment)
      .mockResolvedValueOnce(pendingReview);
    render(
      <CommentListPage
        documentId={42}
        githubReviewTarget={{ pullRequestUrl, relativePath }}
      />,
    );
    const name = "Save to GitHub review";
    const exportButton = await screen.findByRole("button", { name });
    expect(exportButton).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
    await waitFor(() => expect(exportButton).toBeEnabled());
    fireEvent.click(exportButton);
    const dialog = await screen.findByRole("alertdialog", {
      name: "Save comments to GitHub review?",
    });
    expect(
      within(dialog).getByRole("link", { name: pullRequestUrl }),
    ).toHaveAttribute("href", pullRequestUrl);
    expect(dialog).toHaveTextContent(relativePath);
    expect(dialog).toHaveTextContent("Lines 4-5");
    expect(dialog).toHaveTextContent("Skipping 2 selected");
    expect(within(dialog).queryByText("Bot comment.")).toBeNull();
    expect(within(dialog).queryByText("Stale comment.")).toBeNull();
    expect(saveComment).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(saveComment).not.toHaveBeenCalled();

    fireEvent.click(exportButton);
    const confirm = await screen.findByRole("button", {
      name: "Save 3 comments",
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(saveComment).toHaveBeenCalledTimes(1));
    expect(confirm).toBeDisabled();
    firstSave.resolve(pendingReview);

    const results = await screen.findByRole("region", {
      name: "GitHub review save results",
    });
    expect(within(results).getByRole("status")).toHaveTextContent(
      "1 saved to pending review · 1 already submitted · 1 failed",
    );
    expect(
      within(results).getByRole("link", { name: "View pending GitHub review" }),
    ).toHaveAttribute("href", pendingReview.url);
    expect(
      within(results).getByRole("link", {
        name: "Line 6 (originally line 3) · View submitted comment",
      }),
    ).toHaveAttribute("href", submittedComment.url);
    expect(results).toHaveTextContent(
      "Second comment. — The selected lines are outside a single available PR diff hunk.",
    );
    expect(
      screen.getByRole("checkbox", { name: /Select comment 2:/ }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /Select comment 1:/ }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /Select comment 3:/ }),
    ).not.toBeChecked();

    fireEvent.click(exportButton);
    fireEvent.click(
      await screen.findByRole("button", { name: "Save 1 comment" }),
    );
    await waitFor(() => {
      const retryResults = screen.getByRole("region", {
        name: "GitHub review save results",
      });
      expect(within(retryResults).getByRole("status")).toHaveTextContent(
        "0 failed",
      );
    });
    expect(
      saveComment.mock.calls.map(([request]) => request.commentId),
    ).toEqual([1n, 2n, 3n, 2n]);
    expect(saveComment.mock.calls[1][0]).toMatchObject({
      documentId: 42n,
      headSha: githubHeadSha,
      displayedMarkdown: markdown,
      createdAt,
      body: "Second comment.",
      startLine: 4,
      endLine: 5,
    });
    expect(exportButton).toBeDisabled();
  });

  it("renders both source versions from the API and hides snapshot text for a deleted document", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          filePath: "/tmp/example.md",
          comments: [
            {
              ...createComment({ sourceText: "**Before**" }),
              currentSourceText: "**After**",
            },
          ],
        }),
      ),
    );
    const { rerender } = render(<CommentListPage documentId={42} />);
    expect(await screen.findByText("After")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "At comment time" }),
    ).toHaveTextContent("Before");
    expect(screen.getByRole("region", { name: "Current" })).toHaveTextContent(
      "After",
    );
    rerender(<CommentListPage documentId={42} documentDeleted />);
    expect(
      screen.getByText("The target lines have been deleted."),
    ).toBeInTheDocument();
    expect(screen.queryByText("After")).toBeNull();
    expect(screen.getByText("Before")).toBeInTheDocument();
  });

  it("renders the empty message from the filter hook", () => {
    render(<CommentList actions={createCommentActions()} comments={[]} />);
    expect(
      screen.getByText("No comments matching the selected states."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Bulk comment actions" }),
    ).toBeNull();
  });

  it("passes current and original source ranges to comment actions", async () => {
    const cases = [
      [createComment({ endLine: 5, originalEndLine: 5 }), "Lines 3-5"],
      [
        createComment({
          body: "Moved range.",
          endLine: 8,
          id: 2,
          originalEndLine: 3,
          originalStartLine: 2,
          startLine: 7,
        }),
        "Lines 7-8 (originally lines 2-3)",
      ],
      [
        createComment({
          body: "Stale range.",
          endLine: 9,
          id: 3,
          originalEndLine: 6,
          originalStartLine: 4,
          state: "stale",
        }),
        "Originally lines 4-6",
      ],
    ] as const;

    for (const [comment, lineLabel] of cases) {
      render(
        <CommentList actions={createCommentActions()} comments={[comment]} />,
      );

      fireEvent.click(screen.getByRole("button", { name: "More actions" }));
      expect(await screen.findByText(lineLabel)).not.toBeNull();
      cleanup();
    }
  });
});
