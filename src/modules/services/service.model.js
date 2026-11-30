import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema(
  {
    freelancerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    title: { type: String, trim: true, required: true, maxlength: 100 },
    description: { type: String, trim: true, required: true, maxlength: 2000 },
    category: { type: String, trim: true, required: true, maxlength: 80 },
    skills: {
      type: [{ type: String, trim: true, maxlength: 50 }],
      default: [],
    },
    pricingType: {
      type: String,
      enum: ["fixed", "hourly"],
      required: true,
    },
    priceMinor: { type: Number, min: 1, max: 100000000, required: true },
    currency: {
      type: String,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      required: true,
    },
    deliveryDays: { type: Number, min: 1, max: 365, default: null },
    status: {
      type: String,
      enum: ["active", "paused"],
      default: "active",
      index: true,
    },
  },
  { timestamps: true }
);

serviceSchema.index({ status: 1, category: 1, createdAt: -1 });

export const Service =
  mongoose.models.Service || mongoose.model("Service", serviceSchema);
