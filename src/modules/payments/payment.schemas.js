import { z } from "zod";

export const paymentHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z.enum(["all", "paid", "pending", "failed"]).default("all"),
  })
  .strict();
