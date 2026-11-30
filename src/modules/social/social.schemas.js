import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const httpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "Enter a valid HTTP or HTTPS URL");

export const createPostSchema = z.object({
  text: z.string().trim().max(3000).default(""),
  portfolioUrl: z.union([httpUrlSchema, z.literal("")]).optional(),
});

export const updatePostSchema = z.object({
  text: z.string().trim().max(3000).optional(),
  portfolioUrl: z.union([httpUrlSchema, z.literal("")]).optional(),
});

export const feedQuerySchema = z.object({
  feed: z.enum(["discover", "following"]).default("discover"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(25).default(10),
  authorId: objectIdSchema.optional(),
  postId: objectIdSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

export const commentSchema = z.object({
  text: z.string().trim().min(1).max(1500),
  parentCommentId: objectIdSchema.optional(),
});

export const reportSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
});

export const friendRequestResponseSchema = z.object({
  action: z.enum(["accept", "decline"]),
});

export const membersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});
