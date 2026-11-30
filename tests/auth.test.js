import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { switchRoleSchema } from "../src/modules/auth/auth.schemas.js";
import { User } from "../src/modules/auth/user.model.js";

test("POST /api/v1/auth/register rejects invalid input", async () => {
  const response = await request(createApp())
    .post("/api/v1/auth/register")
    .send({ email: "invalid", password: "short" });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, "Validation failed");
  assert.ok(Array.isArray(response.body.details));
});

test("password recovery endpoints reject invalid payloads", async () => {
  const app = createApp();
  const forgotResponse = await request(app)
    .post("/api/v1/auth/forgot-password")
    .send({ email: "not-an-email" });
  const resetResponse = await request(app)
    .post("/api/v1/auth/reset-password")
    .send({ token: "short", password: "short" });

  assert.equal(forgotResponse.status, 400);
  assert.equal(resetResponse.status, 400);
  assert.equal(forgotResponse.body.message, "Validation failed");
  assert.equal(resetResponse.body.message, "Validation failed");
});

test("forgot password reports missing SMTP configuration without account lookup", async () => {
  const originalEmailConfig = { ...env.email };
  const originalFindOne = User.findOne;
  env.email.host = "";
  env.email.user = "";
  env.email.password = "";
  User.findOne = () => {
    throw new Error("The account should not be queried");
  };

  try {
    const response = await request(createApp())
      .post("/api/v1/auth/forgot-password")
      .send({ email: "member@example.test" });

    assert.equal(response.status, 503);
    assert.equal(
      response.body.message,
      "Password reset email delivery is not configured"
    );
  } finally {
    Object.assign(env.email, originalEmailConfig);
    User.findOne = originalFindOne;
  }
});

test("GET /api/v1/auth/me requires an access token", async () => {
  const response = await request(createApp()).get("/api/v1/auth/me");

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, "Authentication required");
});

test("GET /api/v1/auth/me rejects an invalid access token", async () => {
  const response = await request(createApp())
    .get("/api/v1/auth/me")
    .set("Authorization", "Bearer invalid-token");

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Access token is invalid or expired");
});

test("account mode switching accepts only freelancer and client roles", () => {
  assert.equal(switchRoleSchema.safeParse({ role: "freelancer" }).success, true);
  assert.equal(switchRoleSchema.safeParse({ role: "client" }).success, true);
  assert.equal(switchRoleSchema.safeParse({ role: "admin" }).success, false);
});

test("registered account roles start with the selected role", () => {
  const user = new User({
    firstName: "Test",
    lastName: "Member",
    email: "member@example.test",
    passwordHash: "hashed-password",
    role: "client",
  });

  assert.deepEqual([...user.roles], ["client"]);
  assert.equal(user.preferredRole, "client");
});

test("POST /api/v1/auth/switch-role requires an access token", async () => {
  const response = await request(createApp())
    .post("/api/v1/auth/switch-role")
    .send({ role: "client" });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required");
});
