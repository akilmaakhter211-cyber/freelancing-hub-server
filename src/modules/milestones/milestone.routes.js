import { Router } from "express";
import { requireAuth, requireRoles } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { createMilestoneCheckout } from "../payments/payment.controller.js";
import {
  approveMilestone,
  requestMilestoneRevision,
  startMilestone,
  submitMilestone,
} from "./milestone.controller.js";
import {
  milestoneNoteSchema,
  milestoneSubmissionSchema,
} from "./milestone.schemas.js";

export const milestoneRouter = Router();

milestoneRouter.use(requireAuth);
milestoneRouter.post(
  "/:milestoneId/checkout",
  requireRoles("client"),
  createMilestoneCheckout
);
milestoneRouter.post(
  "/:milestoneId/start",
  requireRoles("freelancer"),
  startMilestone
);
milestoneRouter.post(
  "/:milestoneId/submit",
  requireRoles("freelancer"),
  validateBody(milestoneSubmissionSchema),
  submitMilestone
);
milestoneRouter.post(
  "/:milestoneId/approve",
  requireRoles("client"),
  approveMilestone
);
milestoneRouter.post(
  "/:milestoneId/request-revision",
  requireRoles("client"),
  validateBody(milestoneNoteSchema),
  requestMilestoneRevision
);
