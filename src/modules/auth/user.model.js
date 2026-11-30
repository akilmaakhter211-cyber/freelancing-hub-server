import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: false }
);

const notificationPreferencesSchema = new mongoose.Schema(
  {
    friendRequests: { type: Boolean, default: true },
    socialActivity: { type: Boolean, default: true },
    messages: { type: Boolean, default: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 50,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 50,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ["freelancer", "client"],
      default: "freelancer",
      required: true,
    },
    roles: {
      type: [{ type: String, enum: ["freelancer", "client"] }],
      default: function defaultRoles() {
        return [this.role || "freelancer"];
      },
      index: true,
    },
    preferredRole: {
      type: String,
      enum: ["freelancer", "client"],
      default: function defaultPreferredRole() {
        return this.role || "freelancer";
      },
    },
    status: {
      type: String,
      enum: ["active", "suspended", "pending"],
      default: "active",
    },
    emailVerifiedAt: { type: Date, default: null },
    emailVerificationTokenHash: { type: String, select: false, default: null },
    emailVerificationExpiresAt: { type: Date, select: false, default: null },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpiresAt: { type: Date, select: false, default: null },
    refreshTokens: { type: [refreshTokenSchema], select: false, default: [] },
    notificationPreferences: {
      type: notificationPreferencesSchema,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = function comparePassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

export const User =
  mongoose.models.User || mongoose.model("User", userSchema);
