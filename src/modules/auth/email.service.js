import nodemailer from "nodemailer";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";

export function isAuthEmailConfigured() {
  return Boolean(env.email.host && env.email.user && env.email.password);
}

function createAuthTransporter() {
  return nodemailer.createTransport({
    host: env.email.host,
    port: env.email.port,
    secure: env.email.port === 465,
    auth: {
      user: env.email.user,
      pass: env.email.password,
    },
  });
}

export async function sendAuthEmail({ to, subject, text }) {
  if (!isAuthEmailConfigured()) {
    console.warn("[AUTH EMAIL] SMTP is not configured; email was not sent.");
    return false;
  }

  await createAuthTransporter().sendMail({
    from: env.email.from,
    to,
    subject,
    text,
  });
  return true;
}

export async function sendPasswordResetEmail({ to, resetUrl }) {
  if (!isAuthEmailConfigured()) {
    throw new ApiError(503, "Password reset email delivery is not configured");
  }

  const escapedResetUrl = resetUrl
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");
  const text = [
    "A password reset was requested for your FreelanceHub account.",
    "",
    "Use this link within 60 minutes to choose a new password:",
    resetUrl,
    "",
    "If you did not request this, you can ignore this email.",
  ].join("\n");

  await createAuthTransporter().sendMail({
    from: env.email.from,
    to,
    subject: "Reset your FreelanceHub password",
    text,
    html: `<p>A password reset was requested for your FreelanceHub account.</p><p><a href="${escapedResetUrl}">Choose a new password</a></p><p>This link expires in 60 minutes. If you did not request this, you can ignore this email.</p>`,
  });
}
