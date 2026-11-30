import mongoose from "mongoose";

const conversationSchema = new mongoose.Schema(
  {
    participantIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      required: true,
      validate: [(participants) => participants.length === 2, "Two participants required"],
    },
    isDemo: { type: Boolean, default: false },
    participantKey: { type: String, required: true, unique: true },
    lastMessageAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

export const Conversation =
  mongoose.models.Conversation ||
  mongoose.model("Conversation", conversationSchema);
