import mongoose from "mongoose";

const hiringRequestSchema = new mongoose.Schema(
  {
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    freelancerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    serviceTitle: { type: String, trim: true, required: true, maxlength: 100 },
    scope: { type: String, trim: true, required: true, maxlength: 2000 },
    pricingType: {
      type: String,
      enum: ["fixed", "hourly"],
      required: true,
    },
    priceMinor: { type: Number, min: 1, required: true },
    budgetMinor: { type: Number, min: 1, required: true },
    estimatedHours: { type: Number, min: 1, max: 10000, default: null },
    currency: {
      type: String,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "cancelled", "completed"],
      default: "pending",
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      default: null,
    },
  },
  { timestamps: true }
);

hiringRequestSchema.index({ clientId: 1, createdAt: -1 });
hiringRequestSchema.index({ freelancerId: 1, createdAt: -1 });

export const HiringRequest =
  mongoose.models.HiringRequest ||
  mongoose.model("HiringRequest", hiringRequestSchema);
