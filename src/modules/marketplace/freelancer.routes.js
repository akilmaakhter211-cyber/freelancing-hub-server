import { Router } from "express";
import { validateQuery } from "../../middlewares/validate.middleware.js";
import { searchFreelancers } from "./freelancer.controller.js";
import { freelancerSearchSchema } from "./freelancer.schemas.js";

export const freelancerRouter = Router();

freelancerRouter.get(
  "/",
  validateQuery(freelancerSearchSchema),
  searchFreelancers
);
