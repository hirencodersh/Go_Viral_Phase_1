import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "../src/validators/auth.validation";

const validationFlows = [
  {
    name: "registration",
    schema: registerSchema,
    input: (password: string) => ({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email: "taylor@example.com",
      dateOfBirth: "1990-05-12",
      password,
      confirmPassword: password,
      termsAccepted: true,
    }),
  },
  {
    name: "login",
    schema: loginSchema,
    input: (password: string) => ({
      email: "taylor@example.com",
      password,
      rememberMe: false,
    }),
  },
  {
    name: "password reset",
    schema: resetPasswordSchema,
    input: (password: string) => ({
      token: "A".repeat(43),
      password,
      confirmPassword: password,
    }),
  },
] as const;

describe.each(validationFlows)("$name password validation", ({ schema, input }) => {
  it.each([
    ["1234567", "Password must be at least 8 characters"],
    ["123456789012345678901", "Password maximum length is 20 characters."],
  ])("rejects passwords with invalid length", (password, message) => {
    const result = schema.safeParse(input(password));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ["password"],
            message,
          }),
        ])
      );
    }
  });

  it.each([8, 10])("accepts passwords of %i characters", (length) => {
    expect(schema.safeParse(input("P".repeat(length))).success).toBe(true);
  });
});

const emailValidationFlows = [
  {
    name: "registration",
    schema: registerSchema,
    input: (email: string) => ({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email,
      dateOfBirth: "1990-05-12",
      password: "Passw0rd!",
      confirmPassword: "Passw0rd!",
      termsAccepted: true,
    }),
  },
  {
    name: "forgot password",
    schema: forgotPasswordSchema,
    input: (email: string) => ({ email }),
  },
] as const;

describe.each(emailValidationFlows)("$name email validation", ({ schema, input }) => {
  it.each([
    "invalid-email",
    "missing-domain@",
    "test@example",
    "test@@example.com",
    "test@example.c",
  ])(
    "rejects malformed email addresses",
    (email) => {
      const result = schema.safeParse(input(email));

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ["email"],
              message: "Enter a valid email address",
            }),
          ])
        );
      }
    }
  );

  it("trims and lowercases valid email addresses", () => {
    const result = schema.safeParse(input(" TAYLOR@EXAMPLE.COM "));

    expect(result.success).toBe(true);
    if (result.success) {
      const parsed = result.data as { email?: string; identifier?: string };
      expect(parsed.email ?? parsed.identifier).toBe("taylor@example.com");
    }
  });

  it("accepts the documented email regex example", () => {
    expect(schema.safeParse(input("test@example.com")).success).toBe(true);
  });
});

describe("Login identifier validation", () => {
  it.each(["Taylor.Sample", " TAYLOR_1 ", "taylor@example.com", " TAYLOR@EXAMPLE.COM "])(
    "accepts and normalizes %s",
    (identifier) => {
      const result = loginSchema.safeParse({ identifier, password: "Passw0rd!", rememberMe: false });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.email).toBe(identifier.trim().toLowerCase());
    }
  );

  it("continues accepting the legacy email property", () => {
    expect(loginSchema.safeParse({ email: "taylor@example.com", password: "Passw0rd!" }).success).toBe(true);
  });
});
