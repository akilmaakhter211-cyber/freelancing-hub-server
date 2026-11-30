import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody, validateQuery } from "../../middlewares/validate.middleware.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";
import { ApiError } from "../../utils/api-error.js";
import { imageUpload } from "./media-upload.middleware.js";
import {
  createPortfolioProject,
  deletePortfolioProject,
  getPortfolioProjects,
  updatePortfolioProject,
} from "./portfolio.controller.js";
import {
  portfolioProjectSchema,
  portfolioProjectUpdateSchema,
  portfolioProjectsQuerySchema,
} from "./portfolio.schemas.js";

export const portfolioRouter = Router();

portfolioRouter.use(
  requireAuth,
  requireActiveSocialUser,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  })
);
portfolioRouter.get(
  "/projects",
  validateQuery(portfolioProjectsQuerySchema),
  getPortfolioProjects
);
portfolioRouter.post(
  "/projects",
  imageUpload.array("screenshots", 6),
  (req, res, next) => {
    if (typeof req.body.skills === "string") {
      try {
        req.body.skills = JSON.parse(req.body.skills);
      } catch {
        return next(
          new ApiError(400, "Project skills must be a valid JSON array")
        );
      }
      if (!Array.isArray(req.body.skills)) {
        return next(new ApiError(400, "Project skills must be a valid array"));
      }
    }
    return next();
  },
  validateBody(portfolioProjectSchema),
  createPortfolioProject
);
portfolioRouter.patch(
  "/projects/:projectId",
  validateBody(portfolioProjectUpdateSchema),
  updatePortfolioProject
);
portfolioRouter.delete("/projects/:projectId", deletePortfolioProject);
