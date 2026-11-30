import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { updateProfileSchema } from "../src/modules/profiles/profile.schemas.js";

test("profile update accepts valid public profile fields", () => {
  const result = updateProfileSchema.safeParse({
    fullName: "Maruf Ahmmed",
    skills: ["JavaScript", "React"],
    categories: ["Web Development"],
    hourlyRateMinor: 12500,
    currency: "USD",
    availability: "available",
    socialLinks: { github: "https://github.com/example" },
  });

  assert.equal(result.success, true);
});

test("profile update rejects account role and non-HTTP image URLs", () => {
  const result = updateProfileSchema.safeParse({
    role: "admin",
    profilePictureUrl: "javascript:alert(1)",
  });

  assert.equal(result.success, false);
});

test("profile update rejects an empty patch", () => {
  const result = updateProfileSchema.safeParse({});

  assert.equal(result.success, false);
});

test("GET /api/v1/profiles/me requires authentication", async () => {
  const response = await request(createApp()).get("/api/v1/profiles/me");

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required");
});

test("GET /api/v1/users/:userId hides invalid identifiers", async () => {
  const response = await request(createApp()).get("/api/v1/users/not-an-id");

  assert.equal(response.status, 404);
  assert.equal(response.body.message, "Profile not found");
});
