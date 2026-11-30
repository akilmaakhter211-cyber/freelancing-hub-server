import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { paymentHistoryQuerySchema } from "../src/modules/payments/payment.schemas.js";

test("payment history query defaults and validates status and pagination", () => {
  assert.deepEqual(paymentHistoryQuerySchema.safeParse({}).data, {
    page: 1,
    limit: 20,
    status: "all",
  });
  assert.deepEqual(
    paymentHistoryQuerySchema.safeParse({
      page: "3",
      limit: "10",
      status: "paid",
    }).data,
    { page: 3, limit: 10, status: "paid" }
  );
  assert.equal(
    paymentHistoryQuerySchema.safeParse({ status: "refunded" }).success,
    false
  );
  assert.equal(paymentHistoryQuerySchema.safeParse({ limit: "51" }).success, false);
});

test("payment history and payment details require authentication", async () => {
  const app = createApp();
  const historyResponse = await request(app).get("/api/v1/payments");
  const detailResponse = await request(app).get(
    "/api/v1/payments/507f1f77bcf86cd799439011"
  );

  assert.equal(historyResponse.status, 401);
  assert.equal(detailResponse.status, 401);
});
