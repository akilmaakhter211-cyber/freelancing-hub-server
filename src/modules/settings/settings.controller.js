import bcrypt from "bcryptjs";
import { User } from "../auth/user.model.js";
import { Profile } from "../profiles/profile.model.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

const defaultNotificationPreferences = {
  friendRequests: true,
  socialActivity: true,
  messages: true,
};

function clearRefreshCookie(res) {
  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
  });
}

export async function getMySettings(req, res) {
  const user = await User.findOne({
    _id: req.auth.sub,
    status: "active",
  })
    .select("firstName lastName email notificationPreferences")
    .lean();
  if (!user) {
    throw new ApiError(401, "Authentication required");
  }

  const profile = await Profile.findOne({ userId: user._id })
    .select("visibility showEmail")
    .lean();

  return successResponse(res, 200, "Settings loaded", {
    account: {
      name: `${user.firstName} ${user.lastName}`.trim(),
      email: user.email,
      role: req.auth.role,
    },
    notifications: {
      ...defaultNotificationPreferences,
      ...user.notificationPreferences,
    },
    profilePrivacy: {
      visibility: profile?.visibility || "public",
      showEmail: Boolean(profile?.showEmail),
    },
  });
}

export async function updateNotificationPreferences(req, res) {
  const user = await User.findOneAndUpdate(
    { _id: req.auth.sub, status: "active" },
    { $set: { notificationPreferences: req.validatedBody } },
    { new: true, runValidators: true }
  )
    .select("notificationPreferences")
    .lean();
  if (!user) {
    throw new ApiError(401, "Authentication required");
  }

  return successResponse(res, 200, "Notification preferences saved", {
    notifications: {
      ...defaultNotificationPreferences,
      ...user.notificationPreferences,
    },
  });
}

export async function changePassword(req, res) {
  const user = await User.findOne({
    _id: req.auth.sub,
    status: "active",
  }).select(
    "+passwordHash +refreshTokens +passwordResetTokenHash +passwordResetExpiresAt"
  );
  if (!user) {
    throw new ApiError(401, "Authentication required");
  }
  if (!(await user.comparePassword(req.validatedBody.currentPassword))) {
    throw new ApiError(400, "Current password is incorrect");
  }

  user.passwordHash = await bcrypt.hash(req.validatedBody.newPassword, 12);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.refreshTokens = [];
  await user.save();
  clearRefreshCookie(res);

  return successResponse(res, 200, "Password updated. Please sign in again.", {
    signedOut: true,
  });
}
