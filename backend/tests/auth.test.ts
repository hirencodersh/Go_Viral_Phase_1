import jwt from "jsonwebtoken";
import request from "supertest";
import { authService } from "../src/services/auth.service";
import app from "../src/app";
import { AppError } from "../src/utils/AppError";
import { AGE_RESTRICTION_MESSAGE } from "../src/utils/age";

jest.mock("../src/services/auth.service", () => ({
  authService: {
    register: jest.fn(),
    login: jest.fn(),
    getCurrentUser: jest.fn(),
  },
}));

const service = jest.mocked(authService);
const testSecret = "test-secret-with-more-than-thirty-two-characters";
const user = {
  id: "507f1f77bcf86cd799439011",
  fullName: "Taylor Sample",
  username: "taylor.sample",
  email: "taylor@example.com",
};

describe("Authentication API", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.PORT = "5000";
    process.env.MONGO_URI = "mongodb://127.0.0.1:27017/social_test";
    process.env.CLIENT_URL = "http://localhost:5173";
    process.env.JWT_SECRET = testSecret;
    service.register.mockReset();
    service.login.mockReset();
    service.getCurrentUser.mockReset();
  });

  it("validates registration and reports mismatched passwords", async () => {
    const response = await request(app).post("/api/auth/register").send({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email: "taylor@example.com",
      dateOfBirth: "1990-05-12",
      password: "Passw0rd!",
      confirmPassword: "Different9",
      termsAccepted: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "confirmPassword" }),
      ])
    );
    expect(service.register).not.toHaveBeenCalled();
  });

  it("starts registration without issuing a session before email verification", async () => {
    service.register.mockResolvedValue(undefined);

    const response = await request(app).post("/api/auth/register").send({
      fullName: "Taylor Sample",
      username: "Taylor.Sample",
      email: "Taylor@Example.com",
      dateOfBirth: "1990-05-12",
      password: "Passw0rd!",
      confirmPassword: "Passw0rd!",
      termsAccepted: true,
    });

    expect(response.status).toBe(202);
    expect(response.body).toMatchObject({
      success: true,
      data: { emailVerificationRequired: true },
    });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(service.register).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "taylor.sample",
        email: "taylor@example.com",
        dateOfBirth: "1990-05-12",
        termsAccepted: true,
      })
    );
  });

  it("returns a conflict response for duplicate registration", async () => {
    service.register.mockRejectedValue(
      new AppError(409, "Email address is already registered")
    );

    const response = await request(app).post("/api/auth/register").send({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email: "taylor@example.com",
      dateOfBirth: "1990-05-12",
      password: "Passw0rd!",
      confirmPassword: "Passw0rd!",
      termsAccepted: true,
    });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Email address is already registered");
  });

  it("requires a valid date of birth and terms acceptance", async () => {
    const response = await request(app).post("/api/auth/register").send({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email: "taylor@example.com",
      dateOfBirth: "2030-02-31",
      password: "Passw0rd!",
      confirmPassword: "Passw0rd!",
      termsAccepted: false,
    });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "dateOfBirth" }),
        expect.objectContaining({ field: "termsAccepted" }),
      ])
    );
    expect(service.register).not.toHaveBeenCalled();
  });

  it("returns an age restriction response when the server blocks an underage registration", async () => {
    service.register.mockRejectedValue(new AppError(403, AGE_RESTRICTION_MESSAGE));

    const response = await request(app).post("/api/auth/register").send({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email: "taylor@example.com",
      dateOfBirth: "2010-05-12",
      password: "Passw0rd!",
      confirmPassword: "Passw0rd!",
      termsAccepted: true,
    });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe(AGE_RESTRICTION_MESSAGE);
  });

  it("logs in and honors Remember Me with a persistent cookie", async () => {
    service.login.mockResolvedValue({
      token: "signed-token",
      rememberMe: true,
      sessionId: "test-session-id-1",
      user,
    });

    const response = await request(app).post("/api/auth/login").send({
      identifier: "Taylor.Sample",
      password: "Passw0rd!",
      rememberMe: true,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual(user);
    expect(response.body.data.token).toBe("signed-token");
    expect(response.headers["set-cookie"][0]).toContain("Max-Age=2592000");
    expect(service.login).toHaveBeenCalledWith(
      expect.objectContaining({ email: "taylor.sample", rememberMe: true })
    );
  });

  it("sets a partitioned cross-site cookie in production", async () => {
    process.env.NODE_ENV = "production";
    service.login.mockResolvedValue({
      token: "signed-token",
      rememberMe: false,
      sessionId: "test-session-id-2",
      user,
    });

    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({
        email: "taylor@example.com",
        password: "Passw0rd!",
        rememberMe: false,
      });

    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"][0]).toMatch(/SameSite=None/i);
    expect(response.headers["set-cookie"][0]).toMatch(/Secure/i);
    expect(response.headers["set-cookie"][0]).toMatch(/Partitioned/i);
  });

  it("returns a generic unauthorized response for invalid credentials", async () => {
    service.login.mockRejectedValue(
      new AppError(401, "Invalid username/email or password")
    );

    const response = await request(app).post("/api/auth/login").send({
      email: "taylor@example.com",
      password: "WrongPass9",
      rememberMe: false,
    });

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Invalid username/email or password");
  });

  it("rejects registration passwords over 20 characters at the API boundary", async () => {
    const response = await request(app).post("/api/auth/register").send({
      fullName: "Taylor Sample",
      username: "taylor.sample",
      email: "taylor@example.com",
      dateOfBirth: "1990-05-12",
      password: "123456789012345678901",
      confirmPassword: "123456789012345678901",
      termsAccepted: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "password",
          message: "Password maximum length is 20 characters.",
        }),
      ])
    );
    expect(service.register).not.toHaveBeenCalled();
  });

  it("rejects malformed email and overlong passwords at the login API boundary", async () => {
    const response = await request(app).post("/api/auth/login").send({
      email: "not-an-email",
      password: "123456789012345678901",
      rememberMe: false,
    });

    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "email",
          message: "Enter a valid username or email address",
        }),
        expect.objectContaining({
          field: "password",
          message: "Password maximum length is 20 characters.",
        }),
      ])
    );
    expect(service.login).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests to /me", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("returns the current user for a valid cookie", async () => {
    const token = jwt.sign(
      { sub: user.id, dob: "1990-05-12" },
      testSecret,
      { expiresIn: "1h" }
    );
    service.getCurrentUser.mockResolvedValue(user);

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `social_access_token=${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual(user);
    expect(service.getCurrentUser).toHaveBeenCalledWith(user.id);
  });

  it("returns the current user for a valid Bearer token", async () => {
    const token = jwt.sign(
      { sub: user.id, dob: "1990-05-12" },
      testSecret,
      { expiresIn: "1h" }
    );
    service.getCurrentUser.mockResolvedValue(user);

    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual(user);
    expect(service.getCurrentUser).toHaveBeenCalledWith(user.id);
  });

  it("rejects malformed Bearer authorization instead of falling back to a cookie", async () => {
    const cookieToken = jwt.sign(
      { sub: user.id, dob: "1990-05-12" },
      testSecret,
      { expiresIn: "1h" }
    );

    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Basic invalid")
      .set("Cookie", `social_access_token=${cookieToken}`);

    expect(response.status).toBe(401);
    expect(response.body.message).toBe(
      "Invalid or expired authentication token"
    );
    expect(service.getCurrentUser).not.toHaveBeenCalled();
  });

  it("rejects expired authentication cookies", async () => {
    const token = jwt.sign({ sub: user.id, dob: "1990-05-12" }, testSecret, { expiresIn: -1 });

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `social_access_token=${token}`);

    expect(response.status).toBe(401);
    expect(response.body.message).toBe(
      "Invalid or expired authentication token"
    );
    expect(service.getCurrentUser).not.toHaveBeenCalled();
  });

  it("logs out by clearing the authentication cookie", async () => {
    const response = await request(app).post("/api/auth/logout");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.headers["set-cookie"][0]).toMatch(/Expires=/);
  });
});
