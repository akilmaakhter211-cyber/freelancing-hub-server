
import { z } from "zod";

const httpUrl = z
  .string()
  .trim()
  .url("Please enter a valid URL")
  .max(2048)
  .refine(
    (value) => /^https?:\/\//i.test(value),
    "Only HTTP and HTTPS URLs are allowed"
  );

const optionalUrl = z.union([
  z.literal(""),
  httpUrl,
]);

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(1).max(100).optional(),
    professionalTitle: z.string().trim().max(120).optional(),
    bio: z.string().trim().max(2000).optional(),

    skills: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
    categories: z.array(z.string().trim().min(1).max(80)).max(12).optional(),

    experienceYears: z.number().int().min(0).max(70).optional(),
    hourlyRateMinor: z.number().int().min(0).max(100000000).optional(),

    currency: z.string().regex(/^[A-Z]{3}$/).optional(),

    languages: z.array(z.string().trim().min(1).max(50)).max(20).optional(),

    location: z.string().trim().max(120).optional(),

    availability: z.enum([
      "available",
      "limited",
      "unavailable",
    ]).optional(),

    profilePictureUrl: optionalUrl.optional(),
    coverImageUrl: optionalUrl.optional(),

    socialLinks: z
      .object({
        website: optionalUrl.optional(),
        linkedIn: optionalUrl.optional(),
        github: optionalUrl.optional(),
      })
      .strict()
      .optional(),

    visibility: z.enum(["public", "private"]).optional(),
    showEmail: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one profile field is required",
  });
