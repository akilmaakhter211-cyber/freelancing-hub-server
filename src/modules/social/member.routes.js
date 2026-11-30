import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateQuery } from "../../middlewares/validate.middleware.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";
import { searchCommunityMembers } from "./member.controller.js";
import { membersQuerySchema } from "./social.schemas.js";

export const communityMemberRouter = Router();

communityMemberRouter.get(
  "/",
  requireAuth,
  requireActiveSocialUser,
  validateQuery(membersQuerySchema),
  searchCommunityMembers
);
