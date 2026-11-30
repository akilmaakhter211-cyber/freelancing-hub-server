import mongoose from "mongoose";

const milestoneSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    sequence: { type: Number, min: 1, required: true },
    title: { type: String, trim: true, required: true, maxlength: 100 },
    description: { type: String, trim: true, required: true, maxlength: 2000 },
    amountMinor: { type: Number, min: 1, required: true },
    currency: {
      type: String,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      required: true,
    },
    dueAt: { type: Date, default: null },
    status: {
      type: String,
      enum: [
        "awaiting_client_approval",
        "locked",
        "awaiting_payment",
        "ready_to_start",
        "in_progress",
        "submitted",
        "revision_requested",
        "completed",
        "cancelled",
      ],
      default: "awaiting_client_approval",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "checkout_pending", "paid"],
      default: "unpaid",
    },
    clientReviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
    submissionNote: { type: String, trim: true, maxlength: 2000, default: "" },
    deliverableUrls: { type: [String], default: [] },
    checkoutRequestId: { type: String, default: null, select: false },
    checkoutSessionId: { type: String, default: null, select: false },
    checkoutUrl: { type: String, default: null, select: false },
    checkoutExpiresAt: { type: Date, default: null, select: false },
    paidAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

milestoneSchema.index({ projectId: 1, sequence: 1 }, { unique: true });

export const Milestone =
  mongoose.models.Milestone || mongoose.model("Milestone", milestoneSchema);
