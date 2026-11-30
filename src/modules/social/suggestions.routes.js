import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { getSuggestions } from "./social.controller.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";

export const socialSuggestionsRouter = Router();

socialSuggestionsRouter.get(
  "/",
  requireAuth,
  requireActiveSocialUser,
  getSuggestions
);
