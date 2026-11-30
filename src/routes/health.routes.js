import { Router } from "express";
import { successResponse } from "../utils/api-response.js";
import { getDatabaseStatus } from "../config/database.js";

export const healthRouter = Router();

healthRouter.get("/", (req, res) => {
  return successResponse(res, 200, "FreelanceHub API is running", {
    status: "ok",
    database: getDatabaseStatus(),
  });
});
