import { Router } from "express";
import {
  createService,
  getMyServices,
  getServiceById,
  getServices,
  updateService,
} from "./service.controller.js";
import { requireAuth, requireRoles } from "../../middlewares/auth.middleware.js";
import {
  validateBody,
  validateQuery,
} from "../../middlewares/validate.middleware.js";
import {
  createServiceSchema,
  serviceSearchSchema,
  updateServiceSchema,
} from "./service.schemas.js";

export const serviceRouter = Router();

serviceRouter.get("/", validateQuery(serviceSearchSchema), getServices);
serviceRouter.get(
  "/mine",
  requireAuth,
  requireRoles("freelancer"),
  getMyServices
);
serviceRouter.get("/:serviceId", getServiceById);
serviceRouter.post(
  "/",
  requireAuth,
  requireRoles("freelancer"),
  validateBody(createServiceSchema),
  createService
);
serviceRouter.patch(
  "/:serviceId",
  requireAuth,
  requireRoles("freelancer"),
  validateBody(updateServiceSchema),
  updateService
);
