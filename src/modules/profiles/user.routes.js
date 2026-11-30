import { Router } from "express";
import { getPublicProfile } from "./profile.controller.js";

export const userRouter = Router();

userRouter.get("/:userId", getPublicProfile);
