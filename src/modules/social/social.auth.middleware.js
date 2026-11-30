import { User } from "../auth/user.model.js";
import { ApiError } from "../../utils/api-error.js";

export async function requireActiveSocialUser(req, res, next) {
  const user = await User.findOne({
    _id: req.auth.sub,
    status: "active",
  }).select("_id");

  if (!user) {
    return next(new ApiError(401, "Authentication required"));
  }

  return next();
}
