import mongoose from "mongoose";

const screenshotSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true, required: true, maxlength: 2048 },
    publicId: { type: String, trim: true, required: true, maxlength: 255 },
  },
  { _id: false }
);

const portfolioProjectSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    title: { type: String, trim: true, required: true, maxlength: 100 },
    description: { type: String, trim: true, required: true, maxlength: 3000 },
    liveUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    repositoryUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    skills: {
      type: [{ type: String, trim: true, maxlength: 50 }],
      default: [],
    },
    screenshots: {
      type: [screenshotSchema],
      default: [],
      validate: [(images) => images.length <= 6, "At most 6 screenshots are allowed"],
    },
  },
  { timestamps: true }
);

portfolioProjectSchema.index({ ownerId: 1, createdAt: -1 });

export const PortfolioProject =
  mongoose.models.PortfolioProject ||
  mongoose.model("PortfolioProject", portfolioProjectSchema);
