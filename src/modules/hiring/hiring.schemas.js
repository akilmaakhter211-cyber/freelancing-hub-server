import { z } from "zod";

export const createHiringRequestSchema = z
  .object({
    serviceId: z.string().regex(/^[a-f\d]{24}$/i),
    scope: z.string().trim().min(20).max(2000),
    estimatedHours: z.number().int().min(1).max(10000).optional(),
  })
  .strict();

export const updateHiringRequestSchema = z
  .object({
    status: z.enum(["accepted", "declined", "cancelled"]),
  })
  .strict();

export const reviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(10).max(1500),
  })
  .strict();
