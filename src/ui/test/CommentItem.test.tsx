import {
  cleanup,
  createComment,
  createCommentActions,
  createCommentReply,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "./testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentItem } from "../components/comments/CommentItem";
import { toaster } from "../components/ui/toaster";

afterEach(() => {
  cleanup();
  toaster.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const openCommentMenu = async () => {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  return await screen.findByRole("menu");
};

describe("CommentItem", () => {
  it("shows the comment ID and line range above the body instead of in the menu", async () => {
    render(
      <CommentItem
        actions={createCommentActions()}
        comment={createComment({ id: 42, body: "Review this text." })}
        lineLabel="Lines 3–5"
      />,
    );
    const range = screen.getByText("Lines 3–5");
    expect(screen.getByText("#42")).not.toBeNull();
    expect(
      range.compareDocumentPosition(screen.getByText("Review this text.")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const menu = await openCommentMenu();
    expect(within(menu).queryByText("Lines 3–5")).toBeNull();
  });

  it.each(["suggest", "suggestion"])(
    "renders %s blocks as diffs against the comment source",
    async (language) => {
      const { container } = render(
        <CommentItem
          actions={createCommentActions()}
          comment={createComment({
            body: `\`\`\`${language}\nRevised **Markdown**\n\`\`\``,
            replies: [
              createCommentReply({
                body: "```suggest\nAlternative\n```",
              }),
            ],
          })}
          lineLabel="Line 3"
        />,
      );

      expect(screen.queryByText("Suggested change")).toBeNull();
      const code = container.querySelector("pre code.language-diff");
      expect(code?.textContent).toBe("-Body\n+Revised **Markdown**");
      await waitFor(() =>
        expect(code?.querySelector("span[style]")).not.toBeNull(),
      );
      expect(
        screen
          .getByRole("article", { name: "Reply" })
          .querySelector("pre code.language-diff")?.textContent,
      ).toBe("-Body\n+Alternative");
      expect(screen.queryByRole("button", { name: /apply/i })).toBeNull();
    },
  );

  it("renders comment and source Markdown safely with thread metadata", () => {
    const { container } = render(
      <CommentItem
        actions={createCommentActions()}
        comment={createComment({
          author: { type: "bot" },
          body: "**Comment**\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n<script>alert(1)</script>",
          sourceText: [
            "# Source heading",
            "",
            "[Safe link](https://example.com)",
            "",
            "<script>window.sourceTextExecuted = true</script>",
          ].join("\n"),
          state: "stale",
        })}
        lineLabel="Originally line 3"
        showSource
        showState
        variant="card"
      />,
    );

    const target = container.querySelector<HTMLElement>(
      ".comment-source-target",
    )!;
    const sourceMarkdown = target.querySelector<HTMLElement>(
      ".comment-source-markdown",
    )!;
    const rootThread = container.querySelector(".comment-root-thread")!;
    expect(screen.getByRole("article")).not.toBeNull();
    expect(within(target).getByText("At comment time")).not.toBeNull();
    expect(
      within(sourceMarkdown).getByRole("heading", {
        name: "Source heading",
      }),
    ).not.toBeNull();
    expect(
      within(sourceMarkdown)
        .getByRole("link", { name: "Safe link" })
        .getAttribute("href"),
    ).toBe("https://example.com");
    expect(sourceMarkdown.querySelector("script")).toBeNull();
    expect(sourceMarkdown.textContent).toContain(
      "<script>window.sourceTextExecuted = true</script>",
    );
    expect(target.contains(screen.getByText("Comment"))).toBe(false);
    expect(screen.getByText("Comment").tagName).toBe("STRONG");
    expect(container.querySelector("table td")?.textContent).toBe("1");
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(screen.getByText("Bot")).not.toBeNull();
    expect(screen.getByText("Stale")).not.toBeNull();
    expect(rootThread.contains(screen.getByText("Comment"))).toBe(true);
  });

  it("shows a Bot header in the margin without a timestamp", () => {
    const comment = createComment({ author: { type: "bot" } });
    render(
      <CommentItem
        actions={createCommentActions()}
        comment={comment}
        lineLabel="Line 3"
        variant="margin"
      />,
    );
    const header = screen.getByText("Bot").parentElement;
    expect(header?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole("article").querySelector("time")).toBeNull();
  });

  it("expands overflowing source previews independently", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("comment-source-markdown") ? 320 : 0;
      },
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("comment-source-markdown") ? 160 : 0;
      },
    );

    render(
      <CommentItem
        actions={createCommentActions()}
        comment={createComment({
          sourceText: "First long source",
          currentSource: { state: "available", text: "Updated long source" },
        })}
        lineLabel="Line 3"
        showSource
      />,
    );

    const expandButtons = screen.getAllByRole("button", {
      name: "Show full source",
    });
    expect(expandButtons).toHaveLength(2);
    fireEvent.click(expandButtons[0]);
    expect(
      screen
        .getByRole("button", { name: "Collapse source" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      screen.getAllByRole("button", { name: "Show full source" }),
    ).toHaveLength(1);
    const current = within(screen.getByRole("region", { name: "Current" }));
    fireEvent.click(current.getByRole("button", { name: "Show full source" }));
    const original = within(
      screen.getByRole("region", { name: "At comment time" }),
    );
    fireEvent.click(original.getByRole("button", { name: "Collapse source" }));
    expect(
      original
        .getByRole("button", { name: "Show full source" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect(
      current
        .getByRole("button", { name: "Collapse source" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("renders both versions safely and only repeats changed source", () => {
    const actions = createCommentActions();
    const original = createComment({ sourceText: "**Original**" });
    const { container, rerender } = render(
      <CommentItem
        actions={actions}
        comment={{
          ...original,
          currentSource: {
            state: "available",
            text: "**Updated**\n\n<script>alert(1)</script>",
          },
        }}
        lineLabel="Line 3"
        showSource
      />,
    );
    expect(
      within(screen.getByRole("region", { name: "At comment time" })).getByText(
        "Original",
      ).tagName,
    ).toBe("STRONG");
    expect(
      within(screen.getByRole("region", { name: "Current" })).getByText(
        "Updated",
      ).tagName,
    ).toBe("STRONG");
    expect(screen.getByText("Changed")).not.toBeNull();
    expect(container.querySelector("script")).toBeNull();
    rerender(
      <CommentItem
        actions={actions}
        comment={{
          ...original,
          currentSource: { state: "available", text: original.sourceText! },
        }}
        lineLabel="Line 3"
        showSource
      />,
    );
    expect(screen.getAllByText("Original")).toHaveLength(1);
    expect(screen.getByText("Unchanged since comment")).not.toBeNull();
    expect(screen.queryByText("Changed")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Show full source" }),
    ).toBeNull();
  });

  it.each([
    ["deleted", "The target lines have been deleted."],
    ["unavailable", "The current target lines could not be located."],
  ] as const)(
    "keeps the original when the current target is %s, including resolved comments",
    (state, message) => {
      render(
        <CommentItem
          actions={createCommentActions()}
          comment={createComment({
            state: "resolved",
            currentSource: { state },
          })}
          lineLabel="Line 3"
          showSource
        />,
      );
      expect(
        screen.getByRole("region", { name: "At comment time" }),
      ).not.toBeNull();
      expect(screen.getByText(message)).not.toBeNull();
      expect(screen.queryByRole("region", { name: "Current" })).toBeNull();
    },
  );

  it("edits a comment with focus and keyboard submission", async () => {
    const onUpdateComment = vi.fn(async () => {});
    render(
      <CommentItem
        actions={createCommentActions({ onUpdateComment })}
        comment={createComment({ body: "Original body." })}
        lineLabel="Line 3"
      />,
    );

    const menuButton = screen.getByRole("button", { name: "More actions" });
    menuButton.focus();
    fireEvent.keyDown(menuButton, { key: "Enter" });
    expect(await screen.findByText("Line 3")).not.toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Discarded body." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Original body.")).not.toBeNull();

    await openCommentMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  Updated body.  " },
    });
    fireEvent.keyDown(screen.getByRole("textbox"), {
      ctrlKey: true,
      key: "Enter",
    });
    await waitFor(() =>
      expect(onUpdateComment).toHaveBeenCalledWith(1, "Updated body."),
    );
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  });

  it("deletes a comment only after confirmation", async () => {
    const onDeleteComment = vi.fn(async () => {});
    render(
      <CommentItem
        actions={createCommentActions({ onDeleteComment })}
        comment={createComment()}
        lineLabel="Line 3"
      />,
    );

    await openCommentMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete comment?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onDeleteComment).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    await openCommentMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    fireEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "Delete comment?",
        }),
      ).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() => expect(onDeleteComment).toHaveBeenCalledWith(1));
  });

  it("composes replies and disables the whole thread while saving", async () => {
    let finishReply!: () => void;
    const onReplyComment = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishReply = resolve;
        }),
    );
    render(
      <CommentItem
        actions={createCommentActions({ onReplyComment })}
        comment={createComment({ replies: [createCommentReply()] })}
        lineLabel="Line 3"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    const textbox = screen.getByRole("textbox", { name: "Reply body" });
    expect(document.activeElement).toBe(textbox);
    fireEvent.change(textbox, { target: { value: "  New reply.  " } });
    fireEvent.keyDown(textbox, { key: "Enter", metaKey: true });
    await waitFor(() =>
      expect(onReplyComment).toHaveBeenCalledWith(1, "New reply."),
    );

    expect(
      screen
        .getByRole("button", { name: "More actions" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("button", {
          name: "More actions for reply",
        })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "Add reply" })
        .hasAttribute("disabled"),
    ).toBe(true);

    finishReply();
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Reply body" })).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Reply" }).hasAttribute("disabled"),
    ).toBe(false);
  });

  it("copies comments and reports clipboard failures", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(
      <CommentItem
        actions={createCommentActions()}
        comment={createComment({ body: "**Comment** body." })}
        lineLabel="Line 3"
      />,
    );

    await openCommentMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy comment" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("**Comment** body."),
    );
    expect(await screen.findByText("Comment copied")).not.toBeNull();

    writeText.mockRejectedValueOnce(new Error("Clipboard unavailable."));
    await openCommentMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy comment" }));
    expect(await screen.findByText("Could not copy comment")).not.toBeNull();
    expect(
      screen.getAllByText("Clipboard unavailable.").length,
    ).toBeGreaterThan(0);
  });

  it.each(["active", "stale"] as const)(
    "resolves %s comments, reopens, and undoes resolution from the thread buttons",
    async (state) => {
      const onReopenComment = vi.fn(async () => {});
      const onResolveComment = vi.fn(async () => {});
      const actions = createCommentActions({
        onReopenComment,
        onResolveComment,
      });
      const { rerender } = render(
        <CommentItem
          actions={actions}
          comment={createComment({ state })}
          lineLabel="Line 3"
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
      await waitFor(() => expect(onResolveComment).toHaveBeenCalledWith(1));
      expect(await screen.findByText("Comment resolved")).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(onReopenComment).toHaveBeenCalledWith(1));

      rerender(
        <CommentItem
          actions={actions}
          comment={createComment({ state: "resolved" })}
          lineLabel="Line 3"
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
      await waitFor(() => expect(onReopenComment).toHaveBeenCalledTimes(2));
    },
  );

  it("disables thread actions while resolution is pending", async () => {
    let finishResolve!: () => void;
    const onResolveComment = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishResolve = resolve;
        }),
    );
    const actions = createCommentActions({ onResolveComment });
    const comment = createComment({ replies: [createCommentReply()] });
    const { rerender } = render(
      <CommentItem
        actions={actions}
        comment={comment}
        disabled
        lineLabel="Line 3"
      />,
    );

    const resolveButton = screen.getByRole("button", { name: "Resolve" });
    expect(resolveButton.hasAttribute("disabled")).toBe(true);
    rerender(
      <CommentItem actions={actions} comment={comment} lineLabel="Line 3" />,
    );
    fireEvent.click(resolveButton);
    expect(onResolveComment).toHaveBeenCalledExactlyOnceWith(1);
    for (const name of [
      "Resolve",
      "Reply",
      "More actions",
      "More actions for reply",
    ]) {
      expect(
        screen.getByRole("button", { name }).hasAttribute("disabled"),
      ).toBe(true);
    }

    finishResolve();
    await waitFor(() =>
      expect(resolveButton.hasAttribute("disabled")).toBe(false),
    );
  });

  it("keeps editors open and shows errors when actions fail", async () => {
    const onResolveComment = vi.fn(async () => {
      throw new Error("Server unavailable.");
    });
    const onUpdateComment = vi.fn(async () => {
      throw new Error("Update rejected.");
    });
    render(
      <CommentItem
        actions={createCommentActions({
          onResolveComment,
          onUpdateComment,
        })}
        comment={createComment()}
        lineLabel="Line 3"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    expect(await screen.findByText("Could not resolve comment")).not.toBeNull();
    expect(screen.getAllByText("Server unavailable.").length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText("Comment resolved")).toBeNull();

    await openCommentMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Updated body." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Could not update comment")).not.toBeNull();
    expect(screen.getByRole("textbox")).not.toBeNull();
    expect(screen.getAllByText("Update rejected.").length).toBeGreaterThan(0);
  });

  it("reports a failed resolution undo", async () => {
    const onReopenComment = vi.fn(async () => {
      throw new Error("Reopen rejected.");
    });
    render(
      <CommentItem
        actions={createCommentActions({ onReopenComment })}
        comment={createComment()}
        lineLabel="Line 3"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Could not reopen comment")).not.toBeNull();
    expect(screen.getAllByText("Reopen rejected.").length).toBeGreaterThan(0);
  });
});

it("saves only eligible parent comments to a pending GitHub review and links it", async () => {
  const url = "https://github.com/o/r/pull/1/files";
  const onExportComment = vi.fn(async () => ({
    url,
    state: "pending" as const,
  }));
  const actions = createCommentActions({ onExportComment });
  render(
    <CommentItem
      actions={actions}
      comment={createComment({ replies: [createCommentReply()] })}
      lineLabel="Line 3"
    />,
  );
  // The reply has its own menu, so select the parent menu explicitly.
  fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[0]);
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Save to GitHub review" }),
  );
  await waitFor(() =>
    expect(onExportComment).toHaveBeenCalledExactlyOnceWith(1),
  );
  expect(
    (
      await screen.findByRole("link", { name: "View pending GitHub review" })
    ).getAttribute("href"),
  ).toBe(url);
  cleanup();
  for (const comment of [
    createComment({ author: { type: "bot" } }),
    createComment({ state: "stale" }),
    createComment({ state: "resolved" }),
  ]) {
    render(
      <CommentItem actions={actions} comment={comment} lineLabel="Line 3" />,
    );
    const menu = await openCommentMenu();
    expect(
      within(menu).queryByRole("menuitem", {
        name: "Save to GitHub review",
      }),
    ).toBeNull();
    cleanup();
  }
});

it("identifies an already submitted export without presenting it as pending", async () => {
  const url = "https://github.com/o/r/pull/1#discussion_r10";
  render(
    <CommentItem
      actions={createCommentActions({
        onExportComment: async () => ({ url, state: "submitted" }),
      })}
      comment={createComment()}
      lineLabel="Line 3"
    />,
  );
  await openCommentMenu();
  fireEvent.click(
    screen.getByRole("menuitem", { name: "Save to GitHub review" }),
  );
  expect(
    (
      await screen.findByRole("link", {
        name: "Already submitted — view on GitHub",
      })
    ).getAttribute("href"),
  ).toBe(url);
  expect(
    screen.queryByRole("link", { name: "View pending GitHub review" }),
  ).toBeNull();
});
