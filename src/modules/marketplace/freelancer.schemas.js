import { z } from "zod";

const optionalRate = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.coerce.number().finite().min(0).max(1000000).optional()
);

const optionalRating = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.coerce.number().finite().min(1).max(5).optional()
);

export const freelancerSearchSchema = z
  .object({
    q: z.string().trim().max(100).default(""),
    category: z.string().trim().max(80).optional(),
    skill: z.string().trim().max(50).optional(),
    minRate: optionalRate,
    maxRate: optionalRate,
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default("USD"),
    availability: z.enum(["available", "limited", "unavailable"]).optional(),
    minRating: optionalRating,
    sort: z.enum(["recent", "rate_asc", "rate_desc"]).default("recent"),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict()
  .refine(
    ({ minRate, maxRate }) =>
      minRate === undefined || maxRate === undefined || minRate <= maxRate,
    {
      message: "Minimum hourly rate cannot exceed maximum hourly rate",
      path: ["minRate"],
    }
  );
