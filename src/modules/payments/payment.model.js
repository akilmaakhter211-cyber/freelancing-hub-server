import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    milestoneId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Milestone",
      required: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amountMinor: { type: Number, min: 1, required: true },
    currency: {
      type: String,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      required: true,
    },
    stripeCheckoutSessionId: { type: String, required: true, unique: true },
    stripePaymentIntentId: { type: String, default: null },
    status: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
      index: true,
    },
    paidAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ clientId: 1, createdAt: -1 });

export const Payment =
  mongoose.models.Payment || mongoose.model("Payment", paymentSchema);

const processedStripeEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    eventType: { type: String, required: true },
    processedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const ProcessedStripeEvent =
  mongoose.models.ProcessedStripeEvent ||
  mongoose.model("ProcessedStripeEvent", processedStripeEventSchema);
