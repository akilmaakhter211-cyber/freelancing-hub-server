import mongoose from "mongoose";

const friendRequestSchema = new mongoose.Schema(
  {
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isDemo: { type: Boolean, default: false },
    pairKey: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined"],
      default: "pending",
      index: true,
    },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

friendRequestSchema.index({ requesterId: 1, recipientId: 1 });
friendRequestSchema.index({ recipientId: 1, status: 1, createdAt: -1 });

export const FriendRequest =
  mongoose.models.FriendRequest ||
  mongoose.model("FriendRequest", friendRequestSchema);
