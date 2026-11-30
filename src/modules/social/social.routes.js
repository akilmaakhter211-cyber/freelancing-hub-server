import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody, validateQuery } from "../../middlewares/validate.middleware.js";
import { requireActiveSocialUser } from "./social.auth.middleware.js";
import { imageUpload } from "./media-upload.middleware.js";
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  getComments,
  getFeed,
  likePost,
  reactToComment,
  reportPost,
  unreactToComment,
  unlikePost,
  updatePost,
} from "./social.controller.js";
import {
  commentSchema,
  createPostSchema,
  feedQuerySchema,
  reportSchema,
  updatePostSchema,
} from "./social.schemas.js";

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

export const socialRouter = Router();

socialRouter.use(requireAuth, requireActiveSocialUser);
socialRouter.get("/", validateQuery(feedQuerySchema), getFeed);
socialRouter.post(
  "/",
  writeLimiter,
  imageUpload.single("image"),
  validateBody(createPostSchema),
  createPost
);
socialRouter.patch(
  "/:postId",
  writeLimiter,
  validateBody(updatePostSchema),
  updatePost
);
socialRouter.delete("/:postId", writeLimiter, deletePost);
socialRouter.post("/:postId/like", writeLimiter, likePost);
socialRouter.delete("/:postId/like", writeLimiter, unlikePost);
socialRouter.get("/:postId/comments", getComments);
socialRouter.post(
  "/:postId/comments",
  writeLimiter,
  validateBody(commentSchema),
  addComment
);
socialRouter.delete("/comments/:commentId", writeLimiter, deleteComment);
socialRouter.post(
  "/comments/:commentId/reaction",
  writeLimiter,
  reactToComment
);
socialRouter.delete(
  "/comments/:commentId/reaction",
  writeLimiter,
  unreactToComment
);
socialRouter.post(
  "/:postId/report",
  writeLimiter,
  validateBody(reportSchema),
  reportPost
);
