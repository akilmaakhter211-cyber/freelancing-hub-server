import mongoose from "mongoose";

const projectSchema = new mongoose.Schema(
  {
    hiringRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "HiringRequest",
      required: true,
      unique: true,
    },
    isDemo: { type: Boolean, default: false },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    freelancerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, trim: true, required: true, maxlength: 100 },
    description: { type: String, trim: true, required: true, maxlength: 2000 },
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
      enum: [
        "Pending",
        "Awaiting Approval",
        "Active",
        "Completed",
        "Cancelled",
        "Disputed",
      ],
      default: "Active",
      index: true,
    },
    milestonePlanStatus: {
      type: String,
      enum: [
        "not_proposed",
        "awaiting_client_approval",
        "changes_requested",
        "approved",
      ],
      default: "not_proposed",
    },
    milestonePlanChangesNote: { type: String, trim: true, maxlength: 1000, default: "" },
    milestonePlanApprovedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

projectSchema.index({ clientId: 1, status: 1, createdAt: -1 });
projectSchema.index({ freelancerId: 1, status: 1, createdAt: -1 });

export const Project =
  mongoose.models.Project || mongoose.model("Project", projectSchema);
