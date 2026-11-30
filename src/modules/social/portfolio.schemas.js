import { z } from "zod";

const httpUrl = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine((value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  });

const portfolioProjectFields = {
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(3000),
  liveUrl: z.union([httpUrl, z.literal("")]),
  repositoryUrl: z.union([httpUrl, z.literal("")]),
  skills: z.array(z.string().trim().min(1).max(50)).max(15),
};

export const portfolioProjectSchema = z.object({
  ...portfolioProjectFields,
  liveUrl: portfolioProjectFields.liveUrl.optional(),
  repositoryUrl: portfolioProjectFields.repositoryUrl.optional(),
  skills: portfolioProjectFields.skills.default([]),
});

export const portfolioProjectUpdateSchema = z
  .object({
    title: portfolioProjectFields.title.optional(),
    description: portfolioProjectFields.description.optional(),
    liveUrl: portfolioProjectFields.liveUrl.optional(),
    repositoryUrl: portfolioProjectFields.repositoryUrl.optional(),
    skills: portfolioProjectFields.skills.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one project field is required",
  });

export const portfolioProjectsQuerySchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});
