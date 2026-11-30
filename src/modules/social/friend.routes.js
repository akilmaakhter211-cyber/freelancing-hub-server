import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";
import {
  cancelFriendRequest,
  getFriendRequests,
  getFriendStatus,
  getFriends,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
} from "./friend.controller.js";
import { friendRequestResponseSchema } from "./social.schemas.js";

export const friendRouter = Router();

friendRouter.use(
  requireAuth,
  requireActiveSocialUser,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
  })
);
friendRouter.get("/", getFriends);
friendRouter.get("/requests", getFriendRequests);
friendRouter.get("/status/:userId", getFriendStatus);
friendRouter.delete("/:userId", removeFriend);
friendRouter.post("/:userId/request", sendFriendRequest);
friendRouter.patch(
  "/requests/:requestId",
  validateBody(friendRequestResponseSchema),
  respondFriendRequest
);
friendRouter.delete("/requests/:requestId", cancelFriendRequest);
