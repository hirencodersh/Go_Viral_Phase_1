import type { RequestHandler } from "express";
import { authCookieOptions, AUTH_COOKIE_NAME } from "../middleware/authenticate";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { authService } from "../services/auth.service";
import { sessionService } from "../services/session.service";
import { passwordResetService } from "../services/passwordReset.service";
import { emailVerificationService } from "../services/emailVerification.service";
import type { AuthResult, LoginInput, RegisterInput } from "../types/auth.types";

const rememberMeCookieAge = 30 * 24 * 60 * 60 * 1000;

const sendAuthResponse = (
  res: Parameters<RequestHandler>[1],
  result: AuthResult,
  statusCode = 200
) => {
  const cookieOptions = authCookieOptions();
  if (result.rememberMe) {
    res.cookie(AUTH_COOKIE_NAME, result.token, {
      ...cookieOptions,
      maxAge: rememberMeCookieAge,
    });
  } else {
    res.cookie(AUTH_COOKIE_NAME, result.token, cookieOptions);
  }

  res.status(statusCode).json({
    success: true,
    message: statusCode === 201 ? "Account created successfully" : "Login successful",
    data: { user: result.user, token: result.token, sessionId: result.sessionId },
  });
};

export const register = asyncHandler(async (req, res) => {
  await authService.register(req.body as RegisterInput);
  res.status(202).json({
    success: true,
    message: "Registration started. Enter the verification code sent to your email.",
    data: { emailVerificationRequired: true },
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  await emailVerificationService.verifyCode(req.body.email, req.body.otp);
  res.status(200).json({
    success: true,
    message: "Email verified. You can now sign in.",
    data: null,
  });
});

export const resendEmailOtp = asyncHandler(async (req, res) => {
  try {
    await emailVerificationService.resendCode(req.body.email);
  } catch (error) {
    if (!(error instanceof AppError) || ![429, 503].includes(error.statusCode)) {
      throw error;
    }
  }
  res.status(202).json({
    success: true,
    message:
      "If an account exists for this username or email, reset instructions will be sent if email delivery is available.",
    data: null,
  });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body as LoginInput);

  // Get client info for session tracking
  const ip = (req as any).ip || req.headers["x-forwarded-for"] || "unknown";
  const userAgent = req.headers["user-agent"] || "unknown";
  const tabId = req.body.tabId || `tab-${Date.now()}`;
  const ttlSeconds = result.rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60;

  // Invalidate all existing sessions for this user and create a new one.
  // Session tracking is optional; if Redis is unavailable, login still succeeds.
  try {
    await sessionService.invalidateAllSessionsForUser(result.user.id);
    await sessionService.createSession(
      result.user.id,
      result.sessionId,
      tabId,
      ttlSeconds,
      String(ip),
      String(userAgent)
    );
  } catch (error) {
    console.error("Session tracking unavailable, continuing without it:", error);
  }

  sendAuthResponse(res, result);
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const accountFound = await passwordResetService.requestReset(req.body.identifier);
  if (!accountFound) {
    res.status(404).json({
      success: false,
      message: "Account not found",
      data: null,
    });
    return;
  }
  res.status(202).json({
    success: true,
    message:
      "If an account exists for this username or email, reset instructions will be sent if email delivery is available.",
    data: null,
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await passwordResetService.resetPassword(req.body.token, req.body.password);
  res.status(200).json({
    success: true,
    message: "Your password has been reset. You can now sign in.",
    data: null,
  });
});

export const logout: RequestHandler = asyncHandler(async (req, res) => {
  // Invalidate the current session if we have a session ID from the token
  if (req.auth) {
    // Extract session ID from the auth token if available
    const authorizationHeader = req.get("authorization");
    let token: unknown;

    if (authorizationHeader !== undefined) {
      const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
      if (bearerMatch) token = bearerMatch[1];
    } else {
      token = req.cookies?.[AUTH_COOKIE_NAME];
    }

    if (typeof token === "string") {
      try {
        const payload = jwtVerifyHelper(token);
        if (payload?.sid) {
          try {
            await sessionService.invalidateSession(payload.sid);
          } catch {
            // Session tracking unavailable
          }
        }
      } catch {
        // Token may be invalid; still clear the cookie
      }
    }
  }

  res.clearCookie(AUTH_COOKIE_NAME, authCookieOptions());
  res.status(200).json({
    success: true,
    message: "Logged out successfully",
    data: null,
  });
});

export const me = asyncHandler(async (req, res) => {
  if (!req.auth) {
    throw new AppError(401, "Authentication required");
  }

  const user = await authService.getCurrentUser(req.auth.userId);
  const profilePhoto = user.profilePhoto && user.profilePhoto.startsWith("/")
    ? `${(process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "")}${user.profilePhoto}`
    : user.profilePhoto;
  res.status(200).json({
    success: true,
    message: "Authenticated user",
    data: { user: { ...user, profilePhoto } },
  });
});

export const sessionStatus: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) {
    throw new AppError(401, "Authentication required");
  }

  // Extract session ID from the auth token
  const authorizationHeader = req.get("authorization");
  let token: unknown;

  if (authorizationHeader !== undefined) {
    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
    if (bearerMatch) token = bearerMatch[1];
  } else {
    token = req.cookies?.[AUTH_COOKIE_NAME];
  }

  let sessionValid = false;
  let sessionId: string | null = null;

  if (typeof token === "string") {
    try {
      const payload = jwtVerifyHelper(token);
      if (payload?.sid) {
        sessionId = payload.sid;
        try {
          sessionValid = await sessionService.isValidSession(
            req.auth.userId,
            payload.sid
          );
        } catch {
          sessionValid = false;
        }
      }
    } catch {
      sessionValid = false;
    }
  }

  res.status(200).json({
    success: true,
    data: {
      authenticated: !!req.auth,
      sessionValid,
      sessionId,
      userId: req.auth.userId,
    },
  });
});

// Helper to verify JWT without throwing (returns null on failure)
function jwtVerifyHelper(token: string): { sid?: string; sub?: string } | null {
  try {
    const jwt = require("jsonwebtoken");
    const payload = jwt.verify(token, require("../config/env").getJwtSecret()) as
      | { sid?: string; sub?: string }
      | undefined;
    return payload || null;
  } catch {
    return null;
  }
}
