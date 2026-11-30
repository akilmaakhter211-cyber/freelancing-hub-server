import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";

export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createRawToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function createAccessToken(user, role = user.role) {
  return jwt.sign(
    { sub: user.id, role },
    env.jwtAccessSecret,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m" }
  );
}

export function createRefreshToken(user, role = user.role) {
  return jwt.sign(
    { sub: user.id, role, type: "refresh" },
    env.jwtRefreshSecret,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d" }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret);
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret);
}
