import { Router } from "express";
import { requireAuth, requireRoles } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  createProjectReview,
  getFreelancerReviews,
  getServiceReviews,
} from "./review.controller.js";
import { reviewSchema } from "../hiring/hiring.schemas.js";

export const reviewRouter = Router();

reviewRouter.get("/freelancers/:userId", getFreelancerReviews);
reviewRouter.get("/services/:serviceId", getServiceReviews);
reviewRouter.post(
  "/projects/:projectId",
  requireAuth,
  requireRoles("client"),
  validateBody(reviewSchema),
  createProjectReview
);
