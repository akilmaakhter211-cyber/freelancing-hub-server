import { Router } from "express";
import { requireAuth, requireRoles } from "../../middlewares/auth.middleware.js";
import { validateQuery } from "../../middlewares/validate.middleware.js";
import {
  getPaymentDetails,
  getPaymentHistory,
} from "./payment.controller.js";
import { paymentHistoryQuerySchema } from "./payment.schemas.js";

export const paymentRouter = Router();

paymentRouter.use(requireAuth, requireRoles("client", "freelancer"));
paymentRouter.get(
  "/",
  validateQuery(paymentHistoryQuerySchema),
  getPaymentHistory
);
paymentRouter.get("/:paymentId", getPaymentDetails);
