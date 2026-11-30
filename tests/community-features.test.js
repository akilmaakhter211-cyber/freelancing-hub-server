import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  directMessageSchema,
  updateDirectMessageSchema,
} from "../src/modules/social/direct-message.schemas.js";
import {
  friendRequestResponseSchema,
} from "../src/modules/social/social.schemas.js";
import {
  portfolioProjectSchema,
  portfolioProjectUpdateSchema,
} from "../src/modules/social/portfolio.schemas.js";
import { notificationQuerySchema } from "../src/modules/social/notification.schemas.js";

test("friend request response only accepts accept or decline", () => {
  assert.equal(
    friendRequestResponseSchema.safeParse({ action: "accept" }).success,
    true
  );
  assert.equal(
    friendRequestResponseSchema.safeParse({ action: "delete" }).success,
    false
  );
});

test("portfolio project requires a useful description and safe project links", () => {
  assert.equal(
    portfolioProjectSchema.safeParse({
      title: "Community dashboard",
      description: "A dashboard for independent professionals.",
      liveUrl: "https://example.com",
      repositoryUrl: "https://github.com/example/project",
      skills: ["React", "Node.js"],
    }).success,
    true
  );
  assert.equal(
    portfolioProjectSchema.safeParse({
      title: "Unsafe",
      description: "A sufficiently long project description.",
      liveUrl: "javascript:alert(1)",
    }).success,
    false
  );
  assert.equal(portfolioProjectUpdateSchema.safeParse({}).success, false);
});

test("direct messages reject empty and oversized text", () => {
  assert.equal(directMessageSchema.safeParse({ text: "Hello" }).success, true);
  assert.equal(
    directMessageSchema.safeParse({
      text: "Reply",
      replyToMessageId: "507f1f77bcf86cd799439011",
    }).success,
    true
  );
  assert.equal(
    directMessageSchema.safeParse({
      text: "Reply",
      replyToMessageId: "invalid-id",
    }).success,
    false
  );
  assert.equal(directMessageSchema.safeParse({ text: "  " }).success, false);
  assert.equal(
    directMessageSchema.safeParse({ text: "x".repeat(2001) }).success,
    false
  );
  assert.equal(
    updateDirectMessageSchema.safeParse({ text: "Edited message" }).success,
    true
  );
  assert.equal(
    updateDirectMessageSchema.safeParse({ text: "   " }).success,
    false
  );
});

test("notification query applies pagination defaults and bounds", () => {
  assert.deepEqual(notificationQuerySchema.safeParse({}).data, {
    page: 1,
    limit: 20,
  });
  assert.deepEqual(
    notificationQuerySchema.safeParse({ page: "2", limit: "10" }).data,
    { page: 2, limit: 10 }
  );
  assert.equal(
    notificationQuerySchema.safeParse({ page: "0" }).success,
    false
  );
  assert.equal(
    notificationQuerySchema.safeParse({ limit: "51" }).success,
    false
  );
});

test("friend, portfolio, message, notification, and image APIs require authentication", async () => {
  const app = createApp();
  const paths = [
    { method: "get", path: "/api/v1/friends" },
    { method: "get", path: "/api/v1/friends/requests" },
    { method: "get", path: "/api/v1/portfolio/projects" },
    { method: "get", path: "/api/v1/messages/conversations" },
    { method: "get", path: "/api/v1/notifications" },
    { method: "post", path: "/api/v1/notifications/read-all" },
    {
      method: "patch",
      path: "/api/v1/notifications/507f1f77bcf86cd799439011/read",
    },
    {
      method: "patch",
      path: "/api/v1/messages/conversations/507f1f77bcf86cd799439011/507f1f77bcf86cd799439012",
    },
    {
      method: "delete",
      path: "/api/v1/messages/conversations/507f1f77bcf86cd799439011/507f1f77bcf86cd799439012",
    },
    { method: "post", path: "/api/v1/profiles/me/images/avatar" },
  ];

  for (const { method, path } of paths) {
    const response = await request(app)[method](path);
    assert.equal(response.status, 401, `${method.toUpperCase()} ${path} should require authentication`);
  }
});
