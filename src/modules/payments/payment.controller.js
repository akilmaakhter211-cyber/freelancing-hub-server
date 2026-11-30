import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import { Milestone } from "../milestones/milestone.model.js";
import { Project } from "../projects/project.model.js";
import { Payment, ProcessedStripeEvent } from "./payment.model.js";
import {
  constructStripeEvent,
  getStripeClient,
} from "./stripe.service.js";

function requireValidId(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(404, "Milestone not found");
  }
}

function checkoutResponse(res, session) {
  return successResponse(res, 200, "Stripe Checkout is ready", {
    checkoutUrl: session.url,
    sessionId: session.id,
  });
}

async function createSessionForMilestone(stripe, milestone, project, requestId) {
  const clientUrl = env.clientUrl.replace(/\/$/, "");
  const stripeSession = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      client_reference_id: milestone._id.toString(),
      line_items: [
        {
          price_data: {
            currency: milestone.currency.toLowerCase(),
            unit_amount: milestone.amountMinor,
            product_data: { name: milestone.title },
          },
          quantity: 1,
        },
      ],
      success_url: `${clientUrl}/milestones?payment=success&project=${project.id}`,
      cancel_url: `${clientUrl}/milestones?payment=cancelled&project=${project.id}`,
      metadata: {
        milestoneId: milestone._id.toString(),
        projectId: project._id.toString(),
        clientId: project.clientId.toString(),
      },
      payment_intent_data: {
        metadata: {
          milestoneId: milestone._id.toString(),
          projectId: project._id.toString(),
          clientId: project.clientId.toString(),
        },
      },
    },
    { idempotencyKey: `milestone-checkout-${requestId}` }
  );

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const currentMilestone = await Milestone.findOne({
        _id: milestone._id,
        projectId: project._id,
        status: "awaiting_payment",
        paymentStatus: "checkout_pending",
        checkoutRequestId: requestId,
      }).session(session);

      if (!currentMilestone) {
        throw new ApiError(409, "Milestone checkout is no longer available");
      }

      await Payment.create(
        [
          {
            projectId: project._id,
            milestoneId: milestone._id,
            clientId: project.clientId,
            amountMinor: milestone.amountMinor,
            currency: milestone.currency,
            stripeCheckoutSessionId: stripeSession.id,
          },
        ],
        { session }
      );

      currentMilestone.checkoutSessionId = stripeSession.id;
      currentMilestone.checkoutUrl = stripeSession.url;
      currentMilestone.checkoutExpiresAt = new Date(
        stripeSession.expires_at * 1000
      );
      await currentMilestone.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return stripeSession;
}

export async function createMilestoneCheckout(req, res) {
  requireValidId(req.params.milestoneId);
  if (!env.stripe.webhookSecret) {
    throw new ApiError(503, "Stripe webhook verification is not configured");
  }
  const stripe = getStripeClient();
  const milestone = await Milestone.findById(req.params.milestoneId).select(
    "+checkoutRequestId +checkoutSessionId +checkoutUrl +checkoutExpiresAt"
  );

  if (!milestone) {
    throw new ApiError(404, "Milestone not found");
  }

  const project = await Project.findOne({
    _id: milestone.projectId,
    clientId: req.auth.sub,
    status: "Active",
    milestonePlanStatus: "approved",
  });
  if (!project) {
    throw new ApiError(404, "Milestone not found");
  }
  if (milestone.status !== "awaiting_payment") {
    throw new ApiError(409, "This milestone is not waiting for payment");
  }

  if (milestone.paymentStatus === "checkout_pending") {
    if (milestone.checkoutSessionId) {
      const existingSession = await stripe.checkout.sessions.retrieve(
        milestone.checkoutSessionId
      );
      if (existingSession.status === "open" && existingSession.url) {
        return checkoutResponse(res, existingSession);
      }
      if (
        existingSession.status === "complete" &&
        existingSession.payment_status === "paid"
      ) {
        throw new ApiError(
          409,
          "Payment is awaiting webhook confirmation; please refresh shortly"
        );
      }

      await Payment.updateOne(
        {
          stripeCheckoutSessionId: existingSession.id,
          status: "pending",
        },
        { $set: { status: "failed", failedAt: new Date() } }
      );
      await Milestone.updateOne(
        {
          _id: milestone._id,
          paymentStatus: "checkout_pending",
          checkoutSessionId: existingSession.id,
        },
        {
          $set: {
            paymentStatus: "unpaid",
            checkoutRequestId: null,
            checkoutSessionId: null,
            checkoutUrl: null,
            checkoutExpiresAt: null,
          },
        }
      );
      milestone.paymentStatus = "unpaid";
    } else if (!milestone.checkoutRequestId) {
      throw new ApiError(409, "Milestone checkout is already being prepared");
    }
  }

  if (milestone.paymentStatus === "paid") {
    throw new ApiError(409, "This milestone has already been paid");
  }

  let requestId = milestone.checkoutRequestId;
  if (milestone.paymentStatus === "unpaid") {
    requestId = randomUUID();
    const locked = await Milestone.findOneAndUpdate(
      {
        _id: milestone._id,
        status: "awaiting_payment",
        paymentStatus: "unpaid",
      },
      {
        $set: {
          paymentStatus: "checkout_pending",
          checkoutRequestId: requestId,
          checkoutSessionId: null,
          checkoutUrl: null,
          checkoutExpiresAt: null,
        },
      },
      { new: true }
    );
    if (!locked) {
      throw new ApiError(409, "Milestone checkout is already being prepared");
    }
  }

  let stripeSession;
  try {
    stripeSession = await createSessionForMilestone(
      stripe,
      milestone,
      project,
      requestId
    );
  } catch (error) {
    await Milestone.updateOne(
      {
        _id: milestone._id,
        paymentStatus: "checkout_pending",
        checkoutRequestId: requestId,
        checkoutSessionId: null,
      },
      {
        $set: {
          paymentStatus: "unpaid",
          checkoutRequestId: null,
        },
      }
    );
    throw error;
  }

  return checkoutResponse(res, stripeSession);
}

function formatMemberName(user) {
  return user
    ? `${user.firstName || ""} ${user.lastName || ""}`.trim() ||
        "FreelanceHub member"
    : "FreelanceHub member";
}

function serializePayment(payment, project, milestone, role) {
  const counterparty =
    role === "client" ? project?.freelancerId : project?.clientId;

  return {
    id: payment._id.toString(),
    projectId: project?._id?.toString() || payment.projectId.toString(),
    projectTitle: project?.title || "Project",
    milestoneTitle: milestone?.title || "Milestone",
    milestoneSequence: milestone?.sequence || null,
    counterparty: formatMemberName(counterparty),
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    status: payment.status,
    createdAt: payment.createdAt,
    paidAt: payment.paidAt,
    failedAt: payment.failedAt,
    ...(payment.isDemo ? { isDemo: true } : {}),
  };
}

async function findUserProjects(req) {
  const ownerField =
    req.auth.role === "client" ? "clientId" : "freelancerId";
  return Project.find({ [ownerField]: req.auth.sub })
    .select("_id title clientId freelancerId")
    .populate({ path: "clientId", select: "firstName lastName" })
    .populate({ path: "freelancerId", select: "firstName lastName" })
    .lean();
}

function visiblePaymentFilter(req, projects) {
  const projectIds = projects.map((project) => project._id);
  const filter = { projectId: { $in: projectIds } };
  if (req.auth.role === "client") {
    filter.clientId = req.auth.sub;
  } else if (projects.length) {
    filter.$or = projects.map((project) => ({
      projectId: project._id,
      clientId: project.clientId?._id || project.clientId,
    }));
  }
  return filter;
}

export async function getPaymentHistory(req, res) {
  const { page, limit, status } = req.validatedQuery;
  const projects = await findUserProjects(req);
  const baseFilter = visiblePaymentFilter(req, projects);
  const paymentFilter = { ...baseFilter };
  if (status !== "all") {
    paymentFilter.status = status;
  }

  const [payments, total, totals] = await Promise.all([
    Payment.find(paymentFilter)
      .select(
        "_id projectId milestoneId amountMinor currency status createdAt paidAt failedAt isDemo"
      )
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(paymentFilter),
    Payment.aggregate([
      { $match: baseFilter },
      {
        $group: {
          _id: {
            currency: "$currency",
            status: "$status",
            isDemo: "$isDemo",
          },
          amountMinor: { $sum: "$amountMinor" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);
  const milestoneIds = [
    ...new Set(payments.map((payment) => payment.milestoneId.toString())),
  ].map((id) => new mongoose.Types.ObjectId(id));
  const milestones = milestoneIds.length
    ? await Milestone.find({ _id: { $in: milestoneIds } })
        .select("_id title sequence")
        .lean()
    : [];
  const projectMap = new Map(
    projects.map((project) => [project._id.toString(), project])
  );
  const milestoneMap = new Map(
    milestones.map((milestone) => [milestone._id.toString(), milestone])
  );
  const totalsByCurrency = new Map();
  for (const totalItem of totals) {
    const currency = totalItem._id.currency;
    const isDemo = Boolean(totalItem._id.isDemo);
    const totalsKey = `${currency}:${isDemo ? "demo" : "actual"}`;
    const current = totalsByCurrency.get(totalsKey) || {
      currency,
      isDemo,
      paidMinor: 0,
      pendingMinor: 0,
      failedMinor: 0,
      paidCount: 0,
      pendingCount: 0,
      failedCount: 0,
    };
    const amountKey = `${totalItem._id.status}Minor`;
    const countKey = `${totalItem._id.status}Count`;
    current[amountKey] = totalItem.amountMinor;
    current[countKey] = totalItem.count;
    totalsByCurrency.set(totalsKey, current);
  }

  return successResponse(res, 200, "Payment history loaded", {
    role: req.auth.role,
    totals: [...totalsByCurrency.values()].sort(
      (a, b) =>
        a.currency.localeCompare(b.currency) ||
        Number(a.isDemo) - Number(b.isDemo)
    ),
    payments: payments.map((payment) =>
      serializePayment(
        payment,
        projectMap.get(payment.projectId.toString()),
        milestoneMap.get(payment.milestoneId.toString()),
        req.auth.role
      )
    ),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  });
}

export async function getPaymentDetails(req, res) {
  if (!mongoose.isValidObjectId(req.params.paymentId)) {
    throw new ApiError(404, "Payment not found");
  }

  const payment = await Payment.findById(req.params.paymentId).lean();
  if (!payment) {
    throw new ApiError(404, "Payment not found");
  }

  const ownerField =
    req.auth.role === "client" ? "clientId" : "freelancerId";
  if (
    req.auth.role === "client" &&
    payment.clientId.toString() !== req.auth.sub
  ) {
    throw new ApiError(404, "Payment not found");
  }
  const project = await Project.findOne({
    _id: payment.projectId,
    [ownerField]: req.auth.sub,
    clientId: payment.clientId,
  })
    .select("_id title clientId freelancerId")
    .populate({ path: "clientId", select: "firstName lastName" })
    .populate({ path: "freelancerId", select: "firstName lastName" })
    .lean();
  if (!project) {
    throw new ApiError(404, "Payment not found");
  }
  const milestone = await Milestone.findOne({
    _id: payment.milestoneId,
    projectId: payment.projectId,
  })
    .select("_id title sequence")
    .lean();

  return successResponse(res, 200, "Payment details loaded", {
    payment: serializePayment(payment, project, milestone, req.auth.role),
  });
}

function stripeObjectId(value) {
  return typeof value === "string" ? value : value?.id;
}


async function recordStripeEvent(event) {
  if (event.livemode !== false) {
    throw new ApiError(400, "Live-mode Stripe events are not accepted");
  }

  const supportedEvents = new Set([
    "checkout.session.completed",
    "checkout.session.expired",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
  ]);

  // Ignore unsupported Stripe events
  if (!supportedEvents.has(event.type)) {
    console.log("[Stripe Webhook] Ignored event:", event.type);
    return { ignored: true, duplicate: false };
  }

  const checkout = event.data.object;

  console.log("[Stripe Webhook] Processing:", {
    eventId: event.id,
    eventType: event.type,
    sessionId: checkout.id,
    paymentStatus: checkout.payment_status,
  });

  const isPaidEvent =
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded";

  // Do not mark unpaid checkout as paid
  if (isPaidEvent && checkout.payment_status !== "paid") {
    throw new ApiError(400, "Stripe has not confirmed this payment");
  }

  const transaction = await mongoose.startSession();
  let duplicate = false;

  try {
    await transaction.withTransaction(async () => {
      // Check duplicate event
      const processed = await ProcessedStripeEvent.findOne({
        eventId: event.id,
      })
        .select("_id")
        .session(transaction);

      if (processed) {
        duplicate = true;
        console.log("[Stripe Webhook] Duplicate event:", event.id);
        return;
      }

      // Find payment using Checkout Session ID
      const payment = await Payment.findOne({
        stripeCheckoutSessionId: checkout.id,
      }).session(transaction);

      if (!payment) {
        throw new ApiError(
          409,
          `Payment not found for Checkout Session: ${checkout.id}`
        );
      }

      if (payment.isDemo) {
        throw new ApiError(409, "Demo payment cannot be processed by Stripe");
      }

      // Validate Stripe metadata and payment information
      if (
        payment.amountMinor !== checkout.amount_total ||
        payment.currency.toLowerCase() !== checkout.currency?.toLowerCase() ||
        payment.clientId.toString() !== checkout.metadata?.clientId ||
        payment.projectId.toString() !== checkout.metadata?.projectId ||
        payment.milestoneId.toString() !== checkout.metadata?.milestoneId
      ) {
        throw new ApiError(
          400,
          "Stripe Checkout Session does not match the recorded payment"
        );
      }

      // Find associated milestone
      const milestone = await Milestone.findOne({
        _id: payment.milestoneId,
        projectId: payment.projectId,
      }).session(transaction);

      if (!milestone) {
        throw new ApiError(404, "Associated milestone not found");
      }

      // If already paid, don't process the payment again
      if (payment.status === "paid") {
        if (!isPaidEvent) {
          throw new ApiError(
            409,
            "A paid payment cannot be changed to failed"
          );
        }

        await ProcessedStripeEvent.create(
          [{ eventId: event.id, eventType: event.type }],
          { session: transaction }
        );

        return;
      }

      // Verify that this Checkout Session belongs to the pending milestone
      if (
        milestone.status !== "awaiting_payment" ||
        milestone.paymentStatus !== "checkout_pending" ||
        milestone.checkoutSessionId !== checkout.id
      ) {

          console.log("[Stripe Webhook] Milestone mismatch:", {
              status: milestone.status,
              paymentStatus: milestone.paymentStatus,
              savedSessionId: milestone.checkoutSessionId,
              receivedSessionId: checkout.id,
            });
        throw new ApiError(
          409,
          "Milestone is not awaiting this Checkout Session"
        );
      }

      if (isPaidEvent) {
        // Payment successful
        payment.status = "paid";
        payment.stripePaymentIntentId = stripeObjectId(
          checkout.payment_intent
        );
        payment.paidAt = new Date();

        milestone.paymentStatus = "paid";
        milestone.status = "ready_to_start";
        milestone.paidAt = new Date();

        console.log("[Stripe Webhook] Payment successful:", {
          paymentId: payment._id.toString(),
          milestoneId: milestone._id.toString(),
        });
      } else {
        // Checkout expired or asynchronous payment failed
        payment.status = "failed";
        payment.failedAt = new Date();

        milestone.paymentStatus = "unpaid";
        milestone.checkoutRequestId = null;
        milestone.checkoutSessionId = null;
        milestone.checkoutUrl = null;
        milestone.checkoutExpiresAt = null;

        console.log("[Stripe Webhook] Payment failed:", {
          paymentId: payment._id.toString(),
          milestoneId: milestone._id.toString(),
        });
      }

      await payment.save({ session: transaction });
      await milestone.save({ session: transaction });

      // Save processed event to prevent duplicate processing
      await ProcessedStripeEvent.create(
        [{ eventId: event.id, eventType: event.type }],
        { session: transaction }
      );
    });

  } catch (error) {
    console.error("[Stripe Webhook] Processing failed:", {
      eventId: event.id,
      eventType: event.type,
      message: error.message,
      code: error.code,
      stack: error.stack,
    });

    if (
      error?.code === 11000 &&
      (await ProcessedStripeEvent.exists({ eventId: event.id }))
    ) {
      duplicate = true;
    } else {
      throw error;
    }
  } finally {
    await transaction.endSession();
  }

  return {
    ignored: false,
    duplicate,
  };
}



export async function stripeWebhook(req, res) {
  console.log("\n========== STRIPE WEBHOOK RECEIVED ==========");

  try {
    console.log("Content-Type:", req.headers["content-type"]);
    console.log("Is Buffer:", Buffer.isBuffer(req.body));
    console.log(
      "Body Length:",
      Buffer.isBuffer(req.body) ? req.body.length : "Not a Buffer"
    );
    console.log(
      "Signature Present:",
      Boolean(req.get("stripe-signature"))
    );

    const event = constructStripeEvent(
      req.body,
      req.get("stripe-signature")
    );

    console.log("Event ID:", event.id);
    console.log("Event Type:", event.type);

    const result = await recordStripeEvent(event);

    console.log("Webhook Result:", result);
    console.log("========== STRIPE WEBHOOK COMPLETED ==========\n");

    return successResponse(res, 200, result.ignored
      ? "Stripe event ignored"
      : result.duplicate
        ? "Stripe event already processed"
        : "Stripe event processed"
    );

  } catch (error) {
    console.error("\n========== STRIPE WEBHOOK ERROR ==========");
    console.error("Message:", error.message);
    console.error("Status:", error.statusCode || error.status);
    console.error("Stack:", error.stack);
    console.error("===========================================\n");

    throw error;
  }
}

