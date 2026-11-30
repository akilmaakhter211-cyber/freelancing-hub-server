import mongoose from "mongoose";

const postSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    text: { type: String, trim: true, maxlength: 3000, default: "" },
    imageUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    imagePublicId: { type: String, trim: true, maxlength: 255, default: "" },
    portfolioUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    status: {
      type: String,
      enum: ["active", "deleted"],
      default: "active",
      index: true,
    },
  },
  { timestamps: true }
);

postSchema.index({ status: 1, createdAt: -1 });

export const Post =
  mongoose.models.Post || mongoose.model("Post", postSchema);
