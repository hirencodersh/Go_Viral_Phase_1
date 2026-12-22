import type { RequestHandler } from "express";
import { z } from "zod";

const PASSWORD_MAX_LENGTH_MESSAGE =
  "Password maximum length is 20 characters.";
const EMAIL_MAX_LENGTH_MESSAGE = "Email must be 254 characters or fewer";
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(EMAIL_REGEX, "Enter a valid email address")
  .max(254, EMAIL_MAX_LENGTH_MESSAGE);

const loginIdentifierSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Username or email address must be 254 characters or fewer")
  .refine(
    (value) => EMAIL_REGEX.test(value) || USERNAME_REGEX.test(value),
    "Enter a valid username or email address"
  );

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(20, PASSWORD_MAX_LENGTH_MESSAGE)
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "Password must not exceed 72 bytes"
  );

const dateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must use YYYY-MM-DD format")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid date of birth")
  .refine((value) => value <= new Date().toISOString().slice(0, 10), "Date of birth cannot be in the future");

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(15, "Full name must be 15 characters or fewer"),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/,
        "Username must be 3-30 characters and use letters, numbers, dots, or underscores"
      ),
    email: emailSchema,
    dateOfBirth: dateOfBirthSchema,
    password: passwordSchema,
    confirmPassword: passwordSchema,
    termsAccepted: z.literal(true, {
      error: "You must agree to the Terms and Conditions",
    }),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const loginSchema = z
  .object({
    identifier: loginIdentifierSchema.optional(),
    // Accept the previous email property for clients that have not updated.
    email: emailSchema.optional(),
    password: passwordSchema,
    rememberMe: z.boolean().default(false),
    // Optional session tracking for multi-tab single-session enforcement
    tabId: z.string().optional(),
  })
  .refine((input) => Boolean(input.identifier || input.email), {
    path: ["identifier"],
    message: "Enter a username or email address",
  })
  .transform((input) => ({
    email: input.identifier || input.email || "",
    password: input.password,
    rememberMe: input.rememberMe,
    tabId: input.tabId,
  }));

export const forgotPasswordSchema = z
  .object({
    identifier: loginIdentifierSchema.optional(),
    // Keep accepting the prior email property for existing clients.
    email: loginIdentifierSchema.optional(),
  })
  .refine((input) => Boolean(input.identifier || input.email), {
    path: ["identifier"],
    message: "Enter a username or email address",
  })
  .transform((input) => ({ identifier: input.identifier || input.email || "" }));

export const verifyEmailSchema = z.object({
  email: emailSchema,
  otp: z.string().regex(/^\d{6}$/, "Enter the six-digit verification code"),
});

export const resendEmailOtpSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/),
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const validateBody =
  (schema: z.ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(result.error);
      return;
    }

    req.body = result.data;
    next();
  };
