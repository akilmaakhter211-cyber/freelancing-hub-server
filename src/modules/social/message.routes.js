import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";
import {
  directMessageSchema,
  updateDirectMessageSchema,
} from "./direct-message.schemas.js";
import {
  deleteConversationMessage,
  editConversationMessage,
  getConversationMessages,
  listConversations,
  sendConversationMessage,
  startConversation,
} from "./message.controller.js";

export const messageRouter = Router();

messageRouter.use(
  requireAuth,
  requireActiveSocialUser,
  rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
  })
);
messageRouter.get("/conversations", listConversations);
messageRouter.post("/conversations/with/:userId", startConversation);
messageRouter.get(
  "/conversations/:conversationId",
  getConversationMessages
);
messageRouter.patch(
  "/conversations/:conversationId/:messageId",
  validateBody(updateDirectMessageSchema),
  editConversationMessage
);
messageRouter.delete(
  "/conversations/:conversationId/:messageId",
  deleteConversationMessage
);
messageRouter.post(
  "/conversations/:conversationId",
  validateBody(directMessageSchema),
  sendConversationMessage
);
