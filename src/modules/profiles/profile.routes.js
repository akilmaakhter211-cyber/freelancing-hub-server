import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { requireActiveSocialUser } from "../social/social.auth.middleware.js";
import { imageUpload } from "../social/media-upload.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  getMyProfile,
  uploadMyProfileImage,
  updateMyProfile,
} from "./profile.controller.js";
import { updateProfileSchema } from "./profile.schemas.js";

export const profileRouter = Router();

profileRouter.get("/me", requireAuth, getMyProfile);
profileRouter.patch(
  "/me",
  requireAuth,
  validateBody(updateProfileSchema),
  updateMyProfile
);
profileRouter.post(
  "/me/images/:kind",
  requireAuth,
  requireActiveSocialUser,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  imageUpload.single("image"),
  uploadMyProfileImage
);
