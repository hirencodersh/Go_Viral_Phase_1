import { z } from "zod";

export const profileUpdateSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name")
    .max(80, "Full name must be 80 characters or fewer")
    .regex(
      /^\p{L}[\p{L}\p{M}]*(?: +\p{L}[\p{L}\p{M}]*)*$/u,
      "Use letters and spaces only"
    ),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/,
      "Username must be 3-30 characters and use letters, numbers, dots, or underscores"
    ),
  bio: z.string().trim().max(250, "Bio must not exceed 250 characters").default(""),
});

export const rolesUpdateSchema = z.object({
  roles: z
    .array(z.enum(["fan", "creator"]))
    .min(1, "Select at least one account type")
    .max(2, "Select only Fan and/or Creator")
    .refine(
      (roles) => new Set(roles).size === roles.length,
      "Account types cannot be duplicated"
    ),
  contentPolicyConfirmed: z.boolean().optional(),
}).superRefine((input, context) => {
  if (input.roles.includes("creator") && input.contentPolicyConfirmed !== true) {
    context.addIssue({
      code: "custom",
      path: ["contentPolicyConfirmed"],
      message: "Content policy confirmation is required to become a creator",
    });
  }
});
