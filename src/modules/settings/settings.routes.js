import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  changePassword,
  getMySettings,
  updateNotificationPreferences,
} from "./settings.controller.js";
import {
  changePasswordSchema,
  notificationPreferencesSchema,
} from "./settings.schemas.js";

export const settingsRouter = Router();

settingsRouter.use(requireAuth);
settingsRouter.get("/", getMySettings);
settingsRouter.patch(
  "/notifications",
  validateBody(notificationPreferencesSchema),
  updateNotificationPreferences
);
settingsRouter.patch(
  "/password",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  validateBody(changePasswordSchema),
  changePassword
);
