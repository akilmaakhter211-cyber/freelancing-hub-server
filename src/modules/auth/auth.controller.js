import bcrypt from "bcryptjs";
import { User } from "./user.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import {
  isAuthEmailConfigured,
  sendAuthEmail,
  sendPasswordResetEmail,
} from "./email.service.js";
import {
  createAccessToken,
  createRawToken,
  createRefreshToken,
  hashToken,
  verifyRefreshToken,
} from "./token.service.js";
import { env } from "../../config/env.js";
import {
  ACCOUNT_ROLES,
  normalizeAccountRoles,
} from "./account-roles.js";

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: env.nodeEnv === "production" ? "none" : "lax",
    path: "/api/v1/auth",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

function publicUser(user, role = user.role) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role,
    roles: normalizeAccountRoles(user),
    emailVerifiedAt: user.emailVerifiedAt,
  };
}

export async function getMe(req, res) {
  const user = await User.findById(req.auth.sub);
  if (!user || user.status !== "active") {
    throw new ApiError(401, "Authentication required");
  }

  return successResponse(res, 200, "Authenticated user", {
    user: publicUser(user, req.auth.role),
  });
}

async function storeRefreshToken(user, token) {
  const decoded = verifyRefreshToken(token);
  await User.findByIdAndUpdate(user.id, {
    $push: {
      refreshTokens: {
        tokenHash: hashToken(token),
        expiresAt: new Date(decoded.exp * 1000),
      },
    },
  });
}

export async function register(req, res) {
  const existing = await User.findOne({ email: req.validatedBody.email });
  if (existing) {
    throw new ApiError(409, "An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(req.validatedBody.password, 12);
  const verificationToken = createRawToken();
  const user = await User.create({
    ...req.validatedBody,
    passwordHash,
    emailVerificationTokenHash: hashToken(verificationToken),
    emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  const verificationEmailSent = await sendAuthEmail({
    to: user.email,
    subject: "Verify your FreelanceHub email",
    text: `Verification token: ${verificationToken}`,
  });

  return successResponse(
    res,
    201,
    verificationEmailSent
      ? "Registration successful. Check email to verify the account."
      : "Registration successful, but verification email delivery is not configured.",
    { user: publicUser(user) }
  );
}

export async function login(req, res) {
  const user = await User.findOne({ email: req.validatedBody.email })
    .select("+passwordHash +refreshTokens");

  if (!user || !(await user.comparePassword(req.validatedBody.password))) {
    throw new ApiError(401, "Invalid email or password");
  }
  if (user.status !== "active") {
    throw new ApiError(403, "Account is not active");
  }

  const role = user.preferredRole || user.role;
  user.roles = normalizeAccountRoles(user, [role]);
  await user.save();

  const accessToken = createAccessToken(user, role);
  const refreshToken = createRefreshToken(user, role);
  await storeRefreshToken(user, refreshToken);

  res.cookie("refreshToken", refreshToken, refreshCookieOptions());
  return successResponse(res, 200, "Login successful", {
    accessToken,
    user: publicUser(user, role),
  });
}

export async function refresh(req, res) {
  const token = req.cookies.refreshToken;
  if (!token) {
    throw new ApiError(401, "Refresh token is missing");
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(token);
  } catch {
    throw new ApiError(401, "Refresh token is invalid or expired");
  }

  const user = await User.findById(decoded.sub).select("+refreshTokens");
  if (!user || user.status !== "active") {
    throw new ApiError(401, "Refresh session is invalid");
  }

  const activeSession = user.refreshTokens.find(
    (item) =>
      item.tokenHash === hashToken(token) &&
      item.expiresAt.getTime() > Date.now()
  );
  if (!activeSession) {
    throw new ApiError(401, "Refresh session is invalid");
  }
  const role = decoded.role || user.preferredRole || user.role;
  if (
    !ACCOUNT_ROLES.includes(role) ||
    !normalizeAccountRoles(user).includes(role)
  ) {
    throw new ApiError(401, "Refresh session role is invalid");
  }

  await User.updateOne(
    { _id: user.id },
    { $pull: { refreshTokens: { tokenHash: hashToken(token) } } }
  );

  const accessToken = createAccessToken(user, role);
  const nextRefreshToken = createRefreshToken(user, role);
  await storeRefreshToken(user, nextRefreshToken);
  res.cookie("refreshToken", nextRefreshToken, refreshCookieOptions());

  return successResponse(res, 200, "Session refreshed", {
    accessToken,
    user: publicUser(user, role),
  });
}

export async function switchRole(req, res) {
  const { role } = req.validatedBody;
  if (role === req.auth.role) {
    throw new ApiError(409, "You are already using this account mode");
  }

  const user = await User.findOne({
    _id: req.auth.sub,
    status: "active",
  }).select("+refreshTokens");
  if (
    !user ||
    !ACCOUNT_ROLES.includes(req.auth.role) ||
    !normalizeAccountRoles(user).includes(req.auth.role)
  ) {
    throw new ApiError(401, "Authentication required");
  }

  const refreshToken = req.cookies.refreshToken;
  if (!refreshToken) {
    throw new ApiError(401, "Refresh session is required to switch account mode");
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw new ApiError(401, "Refresh session is invalid or expired");
  }

  const refreshTokenHash = hashToken(refreshToken);
  const activeSession = user.refreshTokens.find(
    (item) =>
      item.tokenHash === refreshTokenHash &&
      item.expiresAt.getTime() > Date.now()
  );
  if (
    decoded.sub !== user.id ||
    decoded.type !== "refresh" ||
    (decoded.role && decoded.role !== req.auth.role) ||
    !activeSession
  ) {
    throw new ApiError(401, "Refresh session is invalid");
  }

  user.roles = normalizeAccountRoles(user, [req.auth.role, role]);
  user.preferredRole = role;
  user.refreshTokens = user.refreshTokens.filter(
    (item) => item.tokenHash !== refreshTokenHash
  );

  const accessToken = createAccessToken(user, role);
  const nextRefreshToken = createRefreshToken(user, role);
  const nextRefreshPayload = verifyRefreshToken(nextRefreshToken);
  user.refreshTokens.push({
    tokenHash: hashToken(nextRefreshToken),
    expiresAt: new Date(nextRefreshPayload.exp * 1000),
  });
  await user.save();

  res.cookie("refreshToken", nextRefreshToken, refreshCookieOptions());
  return successResponse(res, 200, "Account mode switched", {
    accessToken,
    user: publicUser(user, role),
  });
}

export async function logout(req, res) {
  const token = req.cookies.refreshToken;

  if (token) {
    await User.updateMany(
      {},
      { $pull: { refreshTokens: { tokenHash: hashToken(token) } } }
    );
  }

  res.clearCookie("refreshToken", {
    httpOnly: true,
    sameSite: env.nodeEnv === "production" ? "none" : "lax",
    path: "/api/v1/auth",
  });
  return successResponse(res, 200, "Logout successful");
}

export async function verifyEmail(req, res) {
  const tokenHash = hashToken(req.validatedBody.token);
  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: { $gt: new Date() },
  }).select("+emailVerificationTokenHash +emailVerificationExpiresAt");

  if (!user) {
    throw new ApiError(400, "Verification token is invalid or expired");
  }

  user.emailVerifiedAt = new Date();
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpiresAt = null;
  await user.save();

  return successResponse(res, 200, "Email verified successfully");
}

export async function forgotPassword(req, res) {
  if (!isAuthEmailConfigured()) {
    throw new ApiError(503, "Password reset email delivery is not configured");
  }

  const user = await User.findOne({ email: req.validatedBody.email })
    .select("+passwordResetTokenHash +passwordResetExpiresAt");

  if (user) {
    const token = createRawToken();
    user.passwordResetTokenHash = hashToken(token);
    user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    const resetUrl = new URL("/reset-password", env.clientUrl);
    resetUrl.searchParams.set("token", token);

    try {
      await sendPasswordResetEmail({
        to: user.email,
        resetUrl: resetUrl.toString(),
      });
    } catch (error) {
      console.error("Password reset email delivery failed", {
        code: error.code || error.name || "unknown",
      });
    }
  }

  return successResponse(
    res,
    200,
    "If the account exists, password reset instructions were sent"
  );
}

export async function resetPassword(req, res) {
  const tokenHash = hashToken(req.validatedBody.token);
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select(
    "+passwordResetTokenHash +passwordResetExpiresAt +refreshTokens"
  );

  if (!user) {
    throw new ApiError(400, "Reset token is invalid or expired");
  }

  user.passwordHash = await bcrypt.hash(req.validatedBody.password, 12);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.refreshTokens = [];
  await user.save();

  return successResponse(res, 200, "Password reset successful");
}
