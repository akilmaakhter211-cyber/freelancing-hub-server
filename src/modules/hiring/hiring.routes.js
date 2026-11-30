import { Router } from "express";
import { requireAuth, requireRoles } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  createHiringRequest,
  getHiringRequests,
  updateHiringRequest,
} from "./hiring.controller.js";
import {
  createHiringRequestSchema,
  updateHiringRequestSchema,
} from "./hiring.schemas.js";

export const hiringRouter = Router();

hiringRouter.use(requireAuth);
hiringRouter.get("/", getHiringRequests);
hiringRouter.post(
  "/",
  requireRoles("client"),
  validateBody(createHiringRequestSchema),
  createHiringRequest
);
hiringRouter.patch(
  "/:requestId",
  validateBody(updateHiringRequestSchema),
  updateHiringRequest
);
