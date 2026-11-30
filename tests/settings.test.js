import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  changePasswordSchema,
  notificationPreferencesSchema,
} from "../src/modules/settings/settings.schemas.js";

test("notification preference updates require all boolean categories", () => {
  assert.equal(
    notificationPreferencesSchema.safeParse({
      friendRequests: true,
      socialActivity: false,
      messages: true,
    }).success,
    true
  );
  assert.equal(
    notificationPreferencesSchema.safeParse({
      friendRequests: true,
      socialActivity: false,
    }).success,
    false
  );
  assert.equal(
    notificationPreferencesSchema.safeParse({
      friendRequests: "yes",
      socialActivity: true,
      messages: true,
    }).success,
    false
  );
});

test("password changes require a current password and a different strong password", () => {
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: "old-password",
      newPassword: "new-password",
    }).success,
    true
  );
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: "same-password",
      newPassword: "same-password",
    }).success,
    false
  );
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: "old-password",
      newPassword: "short",
    }).success,
    false
  );
});

test("settings and payment endpoints require authentication", async () => {
  const app = createApp();
  const responses = await Promise.all([
    request(app).get("/api/v1/settings"),
    request(app).patch("/api/v1/settings/notifications").send({
      friendRequests: true,
      socialActivity: true,
      messages: true,
    }),
    request(app).patch("/api/v1/settings/password").send({
      currentPassword: "current-password",
      newPassword: "new-password-123",
    }),
    request(app).get("/api/v1/payments"),
    request(app).get(
      "/api/v1/payments/507f1f77bcf86cd799439011"
    ),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
  }
});
