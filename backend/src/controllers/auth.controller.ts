import type { RequestHandler } from "express";
import { authCookieOptions, AUTH_COOKIE_NAME } from "../middleware/authenticate";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { authService } from "../services/auth.service";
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
    data: { user: result.user, token: result.token },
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
    message: "If this email has a pending verification and resend is available, a code will be sent.",
    data: null,
  });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body as LoginInput);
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

export const logout: RequestHandler = (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, authCookieOptions());
  res.status(200).json({
    success: true,
    message: "Logged out successfully",
    data: null,
  });
};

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
