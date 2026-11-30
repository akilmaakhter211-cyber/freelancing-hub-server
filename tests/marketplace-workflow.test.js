import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import Stripe from "stripe";
import { createApp } from "../src/app.js";
import {
  buildFreelancerPipeline,
} from "../src/modules/marketplace/freelancer.controller.js";
import { freelancerSearchSchema } from "../src/modules/marketplace/freelancer.schemas.js";
import {
  createServiceSchema,
  serviceSearchSchema,
  updateServiceSchema,
} from "../src/modules/services/service.schemas.js";
import { buildServiceSearchPipeline } from "../src/modules/services/service.controller.js";
import {
  createHiringRequestSchema,
  reviewSchema,
} from "../src/modules/hiring/hiring.schemas.js";
import {
  milestoneNoteSchema,
  milestoneSubmissionSchema,
  proposeMilestonesSchema,
} from "../src/modules/milestones/milestone.schemas.js";
import {
  isMilestoneStartEligible,
  milestonePlanMatchesBudget,
} from "../src/modules/milestones/milestone.transitions.js";
import {
  isStripeTestKey,
  verifyStripeSignature,
} from "../src/modules/payments/stripe.service.js";

test("service listings validate fixed and hourly pricing separately", () => {
  const service = {
    title: "Build a responsive landing page",
    description:
      "I will design and build a responsive landing page for your business.",
    category: "Web Development",
    skills: ["React", "Tailwind"],
    pricingType: "fixed",
    priceMinor: 12500,
    currency: "USD",
    deliveryDays: 7,
  };

  assert.equal(createServiceSchema.safeParse(service).success, true);
  assert.equal(
    createServiceSchema.safeParse({
      ...service,
      pricingType: "fixed",
      deliveryDays: null,
    }).success,
    false
  );
  assert.equal(
    createServiceSchema.safeParse({
      ...service,
      pricingType: "hourly",
      deliveryDays: null,
    }).success,
    true
  );
});

test("service search accepts an empty rating and validates price/rating ranges", () => {
  const result = serviceSearchSchema.safeParse({
    category: "",
    pricingType: "",
    minRating: "",
    minPrice: "15.50",
    maxPrice: "120",
    currency: "usd",
  });

  assert.equal(result.success, true);
  assert.equal(result.data.pricingType, undefined);
  assert.equal(result.data.minRating, undefined);
  assert.equal(result.data.minPrice, 15.5);
  assert.equal(result.data.currency, "USD");
  assert.equal(
    serviceSearchSchema.safeParse({ minRating: "6" }).success,
    false
  );
  assert.equal(
    serviceSearchSchema.safeParse({ minPrice: "100", maxPrice: "20" }).success,
    false
  );
});

test("service discovery limits results to public freelancers and real ratings", () => {
  const filters = serviceSearchSchema.parse({ minRating: "4.5" });
  const pipeline = buildServiceSearchPipeline(filters);
  const publicProfileLookup = pipeline.find(
    (stage) => stage.$lookup?.foreignField === "userId"
  );
  const publicProfileMatch = pipeline.find(
    (stage) => stage.$match?.["profile.visibility"] === "public"
  );
  const freelancerAccountMatch = pipeline.find(
    (stage) => stage.$match?.["freelancer.status"]
  );
  const reviewLookup = pipeline.find(
    (stage) => stage.$lookup?.foreignField === "serviceId"
  );
  const ratingFilter = pipeline.find(
    (stage) => stage.$match?.ratingAverage?.$gte
  );

  assert.ok(publicProfileLookup);
  assert.ok(publicProfileMatch);
  assert.equal(
    freelancerAccountMatch.$match.$or[0]["freelancer.roles"],
    "freelancer"
  );
  assert.ok(reviewLookup);
  assert.equal(ratingFilter.$match.ratingAverage.$gte, 4.5);
});

test("service patches cannot be empty and accept publication state changes", () => {
  assert.equal(updateServiceSchema.safeParse({}).success, false);
  assert.equal(
    updateServiceSchema.safeParse({ status: "paused" }).success,
    true
  );
});

test("hourly hiring requests require valid estimated hours and scope", () => {
  const request = {
    serviceId: "507f1f77bcf86cd799439011",
    scope: "Build a landing page with responsive behavior and contact form.",
    estimatedHours: 16,
  };

  assert.equal(createHiringRequestSchema.safeParse(request).success, true);
  assert.equal(
    createHiringRequestSchema.safeParse({
      ...request,
      estimatedHours: 0,
    }).success,
    false
  );
});

test("review schema requires a valid score and meaningful comment", () => {
  assert.equal(
    reviewSchema.safeParse({ rating: 5, comment: "Great work and communication." })
      .success,
    true
  );
  assert.equal(
    reviewSchema.safeParse({ rating: 6, comment: "Great work and communication." })
      .success,
    false
  );
  assert.equal(
    reviewSchema.safeParse({ rating: 5, comment: "Good" }).success,
    false
  );
});

test("milestone proposals validate deliverables, dates, and plan size", () => {
  const proposal = {
    milestones: [
      {
        title: "Design approval",
        description: "Deliver wireframes and collect client approval.",
        amountMinor: 40000,
        dueAt: "2026-07-01T00:00:00.000Z",
      },
      {
        title: "Final handoff",
        description: "Implement the approved design and hand over the source.",
        amountMinor: 60000,
      },
    ],
  };

  assert.equal(proposeMilestonesSchema.safeParse(proposal).success, true);
  assert.equal(
    proposeMilestonesSchema.safeParse({
      milestones: Array(21).fill(proposal.milestones[0]),
    }).success,
    false
  );
  assert.equal(
    milestoneNoteSchema.safeParse({ note: "Please add acceptance tests." })
      .success,
    true
  );
  assert.equal(
    milestoneSubmissionSchema.safeParse({
      submissionNote: "The approved implementation is ready for review.",
      deliverableUrls: ["https://example.com/deliverable"],
    }).success,
    true
  );
});

test("milestone allocation and sequential start require verified payment and prior approval", () => {
  const plan = [{ amountMinor: 40000 }, { amountMinor: 60000 }];
  assert.equal(milestonePlanMatchesBudget(plan, 100000), true);
  assert.equal(milestonePlanMatchesBudget(plan, 99999), false);

  const current = {
    status: "ready_to_start",
    paymentStatus: "paid",
  };
  assert.equal(
    isMilestoneStartEligible(current, [
      { status: "completed", paymentStatus: "paid" },
    ]),
    true
  );
  assert.equal(isMilestoneStartEligible(current, [{ status: "submitted" }]), false);
  assert.equal(
    isMilestoneStartEligible(current, [
      { status: "completed", paymentStatus: "unpaid" },
    ]),
    false
  );
  assert.equal(
    isMilestoneStartEligible(
      { ...current, paymentStatus: "checkout_pending" },
      [{ status: "completed", paymentStatus: "paid" }]
    ),
    false
  );
});

test("milestone payment configuration accepts only Stripe test keys", () => {
  assert.equal(isStripeTestKey("sk_test_example"), true);
  assert.equal(isStripeTestKey("sk_live_example"), false);
  assert.equal(isStripeTestKey(""), false);
});

test("Stripe webhook verifier rejects unsigned events and accepts signed test events", () => {
  const stripe = new Stripe("sk_test_signature_verification");
  const webhookSecret = "whsec_signature_verification";
  const rawBody = Buffer.from(
    JSON.stringify({
      id: "evt_test_signature",
      type: "checkout.session.completed",
      data: { object: { id: "cs_test_signature" } },
    })
  );
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload: rawBody.toString(),
    secret: webhookSecret,
  });

  assert.equal(
    verifyStripeSignature(rawBody, signature, webhookSecret, stripe).id,
    "evt_test_signature"
  );
  assert.throws(
    () => verifyStripeSignature(rawBody, "invalid", webhookSecret, stripe),
    (error) => error.statusCode === 400
  );
});

test("freelancer discovery aggregates real reviews and filters on their average", () => {
  const filters = freelancerSearchSchema.parse({ minRating: "4.5" });
  const pipeline = buildFreelancerPipeline(filters);
  const reviewLookup = pipeline.find(
    (stage) => stage.$lookup?.foreignField === "freelancerId"
  );
  const ratingFilter = pipeline.find(
    (stage) => stage.$match?.ratingAverage?.$gte
  );
  const resultProjection = pipeline.at(-1).$facet.freelancers.at(-1).$project;

  assert.ok(reviewLookup);
  assert.equal(ratingFilter.$match.ratingAverage.$gte, 4.5);
  assert.equal(resultProjection.ratingAverage, 1);
  assert.equal(resultProjection.reviewCount, 1);
});

test("service search validates query before database access", async () => {
  const response = await request(createApp())
    .get("/api/v1/services")
    .query({ minRating: "8" });

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Validation failed");
});

test("service authoring and project completion require authenticated roles", async () => {
  const serviceResponse = await request(createApp()).post("/api/v1/services");
  const projectResponse = await request(createApp()).patch(
    "/api/v1/projects/507f1f77bcf86cd799439011/complete"
  );

  assert.equal(serviceResponse.status, 401);
  assert.equal(projectResponse.status, 401);
});

test("milestone actions require authentication and Stripe webhooks require a signature", async () => {
  const milestoneResponse = await request(createApp())
    .post("/api/v1/milestones/507f1f77bcf86cd799439011/start");
  const webhookResponse = await request(createApp())
    .post("/api/v1/webhooks/stripe")
    .set("Content-Type", "application/json")
    .send({ type: "checkout.session.completed" });

  assert.equal(milestoneResponse.status, 401);
  assert.notEqual(webhookResponse.status, 200);
  assert.equal(webhookResponse.body.success, false);
});
