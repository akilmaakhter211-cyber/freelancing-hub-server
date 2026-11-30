import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { buildFreelancerPipeline } from "../src/modules/marketplace/freelancer.controller.js";
import { freelancerSearchSchema } from "../src/modules/marketplace/freelancer.schemas.js";

test("freelancer search parses filters and converts numeric query values", () => {
  const result = freelancerSearchSchema.safeParse({
    q: " React ",
    minRate: "40.5",
    maxRate: "100",
    currency: "usd",
    page: "2",
    limit: "8",
  });

  assert.equal(result.success, true);
  assert.equal(result.data.q, "React");
  assert.equal(result.data.minRate, 40.5);
  assert.equal(result.data.currency, "USD");
  assert.equal(result.data.page, 2);
  assert.equal(result.data.limit, 8);
});

test("freelancer search rejects invalid availability and inverted rate ranges", () => {
  assert.equal(
    freelancerSearchSchema.safeParse({ availability: "open" }).success,
    false
  );
  assert.equal(
    freelancerSearchSchema.safeParse({
      minRate: "100",
      maxRate: "20",
    }).success,
    false
  );
});

test("freelancer query pipeline limits results to public active freelancer profiles", () => {
  const pipeline = buildFreelancerPipeline({
    q: ".*",
    category: "Web Development",
    skill: "React",
    minRate: 10,
    maxRate: 100,
    currency: "USD",
    availability: "available",
    sort: "rate_asc",
    page: 2,
    limit: 10,
  });

  assert.equal(pipeline[0].$match.visibility, "public");
  assert.equal(pipeline[0].$match.availability, "available");
  assert.equal(pipeline[0].$match.currency, "USD");
  assert.equal(pipeline[0].$match.hourlyRateMinor.$gt, 0);
  assert.equal(pipeline[0].$match.hourlyRateMinor.$gte, 1000);
  assert.equal(pipeline[0].$match.hourlyRateMinor.$lte, 10000);

  const accountFilter = pipeline.find(
    (stage) => stage.$match?.["user.status"]
  );
  assert.equal(accountFilter.$match.$or[0]["user.roles"], "freelancer");
  assert.equal(
    accountFilter.$match.$or[1].$and[0]["user.roles"].$exists,
    false
  );
  assert.equal(accountFilter.$match.$or[1].$and[1]["user.role"], "freelancer");
  assert.equal(accountFilter.$match["user.status"], "active");

  const searchFilter = pipeline.find(
    (stage) => stage.$match?.$or?.[0]?.displayName
  );
  assert.equal(searchFilter.$match.$or[0].displayName.source, "\\.\\*");

  const resultStages = pipeline.at(-1).$facet.freelancers;
  assert.deepEqual(resultStages[0].$sort, { hourlyRateMinor: 1, _id: 1 });
  assert.equal(resultStages[1].$skip, 10);
  assert.equal(resultStages[2].$limit, 10);
  assert.equal(resultStages[3].$project.email, undefined);
});

test("GET /api/v1/freelancers validates query filters before database access", async () => {
  const response = await request(createApp())
    .get("/api/v1/freelancers")
    .query({ availability: "open" });

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Validation failed");
});
