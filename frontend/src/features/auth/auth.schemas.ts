import { z } from "zod";

const PASSWORD_MAX_LENGTH_MESSAGE =
  "Password maximum length is 20 characters.";
const EMAIL_MAX_LENGTH_MESSAGE = "Email must be 254 characters or fewer";
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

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
    (value) => EMAIL_REGEX.test(value) || /^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$/.test(value),
    "Enter a valid username or email address"
  );

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(20, PASSWORD_MAX_LENGTH_MESSAGE)
  .refine(
    (password) => new TextEncoder().encode(password).length <= 72,
    "Password must be 72 bytes or fewer"
  );

const dateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid date")
  .refine((value) => value <= new Date().toISOString().slice(0, 10), "Date of birth cannot be in the future");

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name")
      .max(15, "Full name must be 15 characters or fewer")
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
        "Use 3-30 letters, numbers, dots, or underscores"
      ),
    email: emailSchema,
    dateOfBirth: dateOfBirthSchema,
    password: passwordSchema,
    confirmPassword: passwordSchema,
    termsAccepted: z.boolean().refine((accepted) => accepted, "You must agree to the Terms and Conditions"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const loginSchema = z.object({
  identifier: loginIdentifierSchema,
  password: passwordSchema,
  rememberMe: z.boolean(),
  // Optional session tracking for multi-tab single-session enforcement
  tabId: z.string().optional(),
});

export const forgotPasswordSchema = z.object({
  identifier: loginIdentifierSchema,
});

export const verifyEmailSchema = z.object({
  email: emailSchema,
  otp: z.string().regex(/^\d{6}$/, "Enter the six-digit verification code"),
});

export type VerifyEmailFormValues = z.infer<typeof verifyEmailSchema>;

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

export type RegisterFormValues = z.infer<typeof registerSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
