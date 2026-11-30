import { z } from "zod";

export const notificationPreferencesSchema = z
  .object({
    friendRequests: z.boolean(),
    socialActivity: z.boolean(),
    messages: z.boolean(),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(8).max(128),
  })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ["newPassword"],
    message: "New password must be different from the current password",
  });
