import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  commentSchema,
  createPostSchema,
  feedQuerySchema,
  membersQuerySchema,
  reportSchema,
} from "../src/modules/social/social.schemas.js";

test("social post schema accepts text and safe HTTP portfolio links", () => {
  const result = createPostSchema.safeParse({
    text: "Sharing my latest project",
    portfolioUrl: "https://example.com/work",
  });

  assert.equal(result.success, true);
});

test("social post schema rejects unsafe portfolio URLs and oversized text", () => {
  const unsafeUrl = createPostSchema.safeParse({
    text: "Portfolio",
    portfolioUrl: "javascript:alert(1)",
  });
  const longText = createPostSchema.safeParse({
    text: "x".repeat(3001),
  });

  assert.equal(unsafeUrl.success, false);
  assert.equal(longText.success, false);
});

test("social feed query applies pagination defaults and caps page size", () => {
  const defaults = feedQuerySchema.safeParse({});
  const invalidLimit = feedQuerySchema.safeParse({ limit: "26" });
  const invalidAuthor = feedQuerySchema.safeParse({
    authorId: "not-an-object-id",
  });

  assert.deepEqual(defaults.data, {
    feed: "discover",
    page: 1,
    limit: 10,
  });
  assert.equal(invalidLimit.success, false);
  assert.equal(invalidAuthor.success, false);
});

test("community member search query validates search and pagination bounds", () => {
  const defaults = membersQuerySchema.safeParse({});
  const search = membersQuerySchema.safeParse({
    q: "  frontend  ",
    page: "2",
    limit: "30",
  });
  const invalidLimit = membersQuerySchema.safeParse({ limit: "31" });

  assert.deepEqual(defaults.data, { page: 1, limit: 20 });
  assert.deepEqual(search.data, { q: "frontend", page: 2, limit: 30 });
  assert.equal(invalidLimit.success, false);
});

test("social comments and reports enforce non-empty bounded text", () => {
  assert.equal(commentSchema.safeParse({ text: "Helpful update" }).success, true);
  assert.equal(
    commentSchema.safeParse({
      text: "A reply",
      parentCommentId: "507f1f77bcf86cd799439011",
    }).success,
    true
  );
  assert.equal(
    commentSchema.safeParse({
      text: "A reply",
      parentCommentId: "invalid-id",
    }).success,
    false
  );
  assert.equal(commentSchema.safeParse({ text: "   " }).success, false);
  assert.equal(reportSchema.safeParse({ reason: "Too short" }).success, false);
  assert.equal(
    reportSchema.safeParse({ reason: "This appears to be spam content." }).success,
    true
  );
});

test("social feeds and member discovery require authentication", async () => {
  const app = createApp();
  const feedResponse = await request(app).get("/api/v1/posts");
  const suggestionsResponse = await request(app).get(
    "/api/v1/social/suggestions"
  );
  const memberResponse = await request(app).get("/api/v1/social/members");
  const commentReactionResponse = await request(app).post(
    "/api/v1/posts/comments/507f1f77bcf86cd799439011/reaction"
  );

  assert.equal(feedResponse.status, 401);
  assert.equal(suggestionsResponse.status, 401);
  assert.equal(memberResponse.status, 401);
  assert.equal(commentReactionResponse.status, 401);
});
