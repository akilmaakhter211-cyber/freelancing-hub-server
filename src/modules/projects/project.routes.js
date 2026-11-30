import { Router } from "express";
import { requireAuth, requireRoles } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  completeProject,
  getProjectById,
  getProjects,
} from "./project.controller.js";
import {
  approveMilestonePlan,
  getProjectMilestones,
  proposeMilestones,
  requestMilestonePlanChanges,
} from "../milestones/milestone.controller.js";
import {
  milestoneNoteSchema,
  proposeMilestonesSchema,
} from "../milestones/milestone.schemas.js";

export const projectRouter = Router();

projectRouter.use(requireAuth);
projectRouter.get("/", getProjects);
projectRouter.get("/:projectId", getProjectById);
projectRouter.get("/:projectId/milestones", getProjectMilestones);
projectRouter.post(
  "/:projectId/milestones",
  requireRoles("freelancer"),
  validateBody(proposeMilestonesSchema),
  proposeMilestones
);
projectRouter.post(
  "/:projectId/milestones/approve-plan",
  requireRoles("client"),
  approveMilestonePlan
);
projectRouter.post(
  "/:projectId/milestones/request-changes",
  requireRoles("client"),
  validateBody(milestoneNoteSchema),
  requestMilestonePlanChanges
);
projectRouter.patch(
  "/:projectId/complete",
  requireRoles("client"),
  completeProject
);
