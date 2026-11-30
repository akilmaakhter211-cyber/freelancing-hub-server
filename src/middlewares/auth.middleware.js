import { ApiError } from "../utils/api-error.js";
import { verifyAccessToken } from "../modules/auth/token.service.js";

export function requireAuth(req, res, next) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    return next(new ApiError(401, "Authentication required"));
  }

  try {
    req.auth = verifyAccessToken(authorization.slice(7));
    return next();
  } catch {
    return next(new ApiError(401, "Access token is invalid or expired"));
  }
}

export function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return next(new ApiError(403, "You do not have permission"));
    }
    return next();
  };
}
