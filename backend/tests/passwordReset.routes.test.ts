import request from "supertest";
import app from "../src/app";
import { passwordResetService } from "../src/services/passwordReset.service";
import { AppError } from "../src/utils/AppError";

jest.mock("../src/services/passwordReset.service", () => ({
  passwordResetService: {
    requestReset: jest.fn(),
    resetPassword: jest.fn(),
  },
}));

const service = jest.mocked(passwordResetService);

describe("Password reset API", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "test";
    service.requestReset.mockReset();
    service.resetPassword.mockReset();
  });

  it.each([
    "taylor@gmail.com",
    "taylor@outlook.com",
    "taylor@microsoft.com",
    "taylor@yopmail.com",
  ])("accepts a reset request for registered email %s", async (email) => {
    service.requestReset.mockResolvedValue(true);

    const response = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email });

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      success: true,
      message:
        "If an account exists for this username or email, reset instructions will be sent if email delivery is available.",
      data: null,
    });
    expect(service.requestReset).toHaveBeenCalledWith(email.toLowerCase());
  });

  it("returns Account not found for an unregistered email", async () => {
    service.requestReset.mockResolvedValue(false);

    const response = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "unknown@example.com" });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      message: "Account not found",
      data: null,
    });
  });

  it("returns a safe mail-service message when sending is unavailable", async () => {
    service.requestReset.mockRejectedValue(
      new AppError(
        503,
        "Password reset email is temporarily unavailable. Please try again later."
      )
    );

    const response = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "taylor@example.com" });

    expect(response.status).toBe(503);
    expect(response.body.message).not.toContain("SMTP_HOST");
    expect(response.body.message).toMatch(/temporarily unavailable/i);
  });

  it("validates reset request email format and maximum length", async () => {
    const response = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: `${"a".repeat(250)}@example.com` });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "email" })])
    );
    expect(service.requestReset).not.toHaveBeenCalled();
  });

  it("validates reset token, password length, and password confirmation", async () => {
    const response = await request(app)
      .post("/api/auth/reset-password")
      .send({
        token: "short",
        password: "short",
        confirmPassword: "different",
      });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "token" }),
        expect.objectContaining({ field: "password" }),
        expect.objectContaining({ field: "confirmPassword" }),
      ])
    );
    expect(service.resetPassword).not.toHaveBeenCalled();
  });

  it("resets the password for a valid reset request", async () => {
    service.resetPassword.mockResolvedValue();
    const token = "A".repeat(43);

    const response = await request(app)
      .post("/api/auth/reset-password")
      .send({
        token,
        password: "Passw0rd!",
        confirmPassword: "Passw0rd!",
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(service.resetPassword).toHaveBeenCalledWith(token, "Passw0rd!");
  });

  it("rejects reset passwords over 10 characters at the API boundary", async () => {
    const token = "A".repeat(43);
    const response = await request(app)
      .post("/api/auth/reset-password")
      .send({
        token,
        password: "12345678901",
        confirmPassword: "12345678901",
      });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "password",
          message: "Password maximum length is 10 characters.",
        }),
      ])
    );
    expect(service.resetPassword).not.toHaveBeenCalled();
  });
});
