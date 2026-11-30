import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";

test("GET /api/v1/health returns API status", async () => {
  const response = await request(createApp()).get("/api/v1/health");

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.status, "ok");
  assert.ok(
    ["disconnected", "connected", "connecting", "disconnecting", "unknown"]
      .includes(response.body.data.database)
  );
});

test("CORS allows each configured frontend origin for credentialed requests", async () => {
  for (const origin of env.clientUrls) {
    const response = await request(createApp())
      .options("/api/v1/auth/login")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    assert.equal(response.status, 204);
    assert.equal(response.headers["access-control-allow-origin"], origin);
    assert.equal(response.headers["access-control-allow-credentials"], "true");
  }
});

test("CORS does not allow an unconfigured frontend origin", async () => {
  const response = await request(createApp())
    .options("/api/v1/auth/login")
    .set("Origin", "https://not-allowed.invalid")
    .set("Access-Control-Request-Method", "POST");

  assert.equal(response.status, 204);
  assert.equal(response.headers["access-control-allow-origin"], undefined);
});
