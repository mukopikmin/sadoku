import { describe, expect, it } from "vitest";
import { toComment, toCommentsDocument } from "../api/comments";
import { create, type MessageInitShape } from "@bufbuild/protobuf";
import {
  CommentSchema,
  CommentAuthorSchema,
  CommentsDocumentSchema,
} from "../gen/sadoku/preview/v1/preview_pb";
import { isUnresolvedComment } from "../models/comment";

const createResponse = (
  overrides: MessageInitShape<typeof CommentSchema> = {},
) =>
  create(CommentSchema, {
    body: "Check this.",
    createdAt: "2026-06-05T00:00:00.000Z",
    endLine: 3,
    id: 1n,
    originalEndLine: 3,
    originalStartLine: 3,
    resolved: false,
    stale: false,
    startLine: 3,
    updatedAt: "2026-06-05T00:00:00.000Z",
    ...overrides,
    author: create(CommentAuthorSchema, {
      type: overrides.author?.type ?? "bot",
    }),
  });

const convertDocument = (
  input: MessageInitShape<typeof CommentsDocumentSchema>,
) => toCommentsDocument(create(CommentsDocumentSchema, input));

describe("comment model", () => {
  it.each([
    [{}, "active", true],
    [{ stale: true }, "stale", true],
    [{ resolved: true }, "resolved", false],
    [
      { resolved: true, resolvedAt: "2026-06-06T00:00:00.000Z" },
      "resolved",
      false,
    ],
  ] as const)(
    "maps API state %j to %s with unresolved=%s",
    (overrides, state, unresolved) => {
      const comment = toComment(createResponse(overrides));
      expect(comment.state).toBe(state);
      expect(isUnresolvedComment(comment)).toBe(unresolved);
    },
  );

  it("gives the resolved state precedence over stale response metadata", () => {
    expect(
      toComment(
        createResponse({
          resolved: true,
          resolvedBy: { type: "bot" },
          stale: true,
        }),
      ),
    ).toMatchObject({
      id: 1,
      resolvedBy: { type: "bot" },
      state: "resolved",
    });
  });

  it("maps documents and replies without exposing response state flags", () => {
    const document = convertDocument({
      comments: [
        createResponse({
          replies: [
            {
              author: { type: "bot" },
              body: "Agreed.",
              createdAt: "2026-06-05T01:00:00.000Z",
              id: 2n,
              reviewRequested: true,
              updatedAt: "2026-06-05T01:00:00.000Z",
            },
          ],
        }),
      ],
      filePath: "/tmp/example.md",
    });

    expect(document).toMatchObject({
      comments: [
        {
          author: { type: "bot" },
          replies: [
            {
              author: { type: "bot" },
              body: "Agreed.",
              id: 2,
              reviewRequested: true,
            },
          ],
          state: "active",
        },
      ],
      filePath: "/tmp/example.md",
    });
    expect(document.comments[0]).not.toHaveProperty("resolved");
    expect(document.comments[0]).not.toHaveProperty("stale");
  });
});

it("validates optional GitHub revision metadata", () => {
  const githubHeadSha = "a".repeat(40);
  expect(
    convertDocument({ comments: [], filePath: "source", githubHeadSha })
      .githubHeadSha,
  ).toBe(githubHeadSha);
  expect(() =>
    convertDocument({
      comments: [],
      filePath: "source",
      githubHeadSha: "invalid",
    }),
  ).toThrow("Invalid GitHub PR revision");
});

it("maps current source separately from resolution", () => {
  expect(
    toComment(createResponse({ currentSourceText: "" })).currentSource,
  ).toEqual({ state: "available", text: "" });
  expect(
    toComment(
      createResponse({ resolved: true, stale: true, sourceDeleted: true }),
    ).currentSource,
  ).toEqual({ state: "deleted" });
  expect(
    toComment(
      createResponse({
        resolved: true,
        stale: true,
        currentSourceText: "Wrong line",
      }),
    ).currentSource,
  ).toEqual({ state: "unavailable" });
  expect(toComment(createResponse()).currentSource).toEqual({
    state: "unavailable",
  });
});
