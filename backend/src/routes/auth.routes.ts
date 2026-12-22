import { Router } from "express";
import { authRateLimit } from "../middleware/authRateLimit";
import { authenticate } from "../middleware/authenticate";
import {
  forgotPassword,
  login,
  logout,
  me,
  register,
  resetPassword,
  resendEmailOtp,
  sessionStatus,
  verifyEmail,
} from "../controllers/auth.controller";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  resendEmailOtpSchema,
  verifyEmailSchema,
  validateBody,
} from "../validators/auth.validation";

const router = Router();

router.post("/register", authRateLimit, validateBody(registerSchema), register);
router.post("/verify-email", authRateLimit, validateBody(verifyEmailSchema), verifyEmail);
router.post("/resend-email-otp", authRateLimit, validateBody(resendEmailOtpSchema), resendEmailOtp);
router.post("/login", authRateLimit, validateBody(loginSchema), login);
router.post("/forgot-password", authRateLimit, validateBody(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", authRateLimit, validateBody(resetPasswordSchema), resetPassword);
router.post("/logout", logout);
router.get("/me", authenticate, me);
router.get("/session-status", authenticate, sessionStatus);

export default router;
