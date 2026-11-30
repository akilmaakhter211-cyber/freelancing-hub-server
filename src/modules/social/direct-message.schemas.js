import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");

export const directMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  replyToMessageId: objectIdSchema.optional(),
});

export const updateDirectMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});
