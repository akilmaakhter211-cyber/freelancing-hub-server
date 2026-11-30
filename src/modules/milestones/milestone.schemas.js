import { z } from "zod";

const milestoneProposalSchema = z
  .object({
    title: z.string().trim().min(3).max(100),
    description: z.string().trim().min(10).max(2000),
    amountMinor: z.number().int().min(1).max(100000000),
    dueAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional()
      .transform((value) => (value ? new Date(value) : null)),
  })
  .strict();

export const proposeMilestonesSchema = z
  .object({
    milestones: z.array(milestoneProposalSchema).min(1).max(20),
  })
  .strict();

export const milestoneNoteSchema = z
  .object({
    note: z.string().trim().min(5).max(1000),
  })
  .strict();

export const milestoneSubmissionSchema = z
  .object({
    submissionNote: z.string().trim().min(10).max(2000),
    deliverableUrls: z
      .array(z.string().url().max(2048))
      .max(10)
      .default([]),
  })
  .strict();
