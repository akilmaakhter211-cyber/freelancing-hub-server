import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateQuery } from "../../middlewares/validate.middleware.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notification.controller.js";
import { notificationQuerySchema } from "./notification.schemas.js";

export const notificationRouter = Router();

notificationRouter.use(
  requireAuth,
  requireActiveSocialUser,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);
notificationRouter.get(
  "/",
  validateQuery(notificationQuerySchema),
  getNotifications
);
notificationRouter.post("/read-all", markAllNotificationsRead);
notificationRouter.patch("/:notificationId/read", markNotificationRead);
