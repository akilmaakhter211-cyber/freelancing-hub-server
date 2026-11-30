import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import {
  followUser,
  unfollowUser,
} from "./social.controller.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";

export const followRouter = Router();

followRouter.use(requireAuth, requireActiveSocialUser);
followRouter.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
  })
);
followRouter.post("/:userId/follow", followUser);
followRouter.delete("/:userId/follow", unfollowUser);
