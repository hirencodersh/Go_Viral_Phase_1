import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { emailService, getEmailServiceErrorCode } from "./email.service";

const OTP_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
export const assertEmailVerificationConfigured = (): void => {
  const secret = process.env.EMAIL_OTP_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError(503, "Email verification is temporarily unavailable. Please try again later.");
  }
};

const hashOtp = (email: string, otp: string): string => {
  assertEmailVerificationConfigured();
  const secret = process.env.EMAIL_OTP_SECRET as string;
  return createHmac("sha256", secret)
    .update(`${email}\0${otp}`)
    .digest("hex");
};

const buildOtpEmailHtml = (otp: string): string => `
<!doctype html>
<html lang="en"><body style="margin:0;padding:32px 16px;background:#f3f6f4;font-family:Arial,sans-serif;color:#1b3928">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #dfe8e1;border-radius:16px"><tr><td style="padding:32px">
      <div style="font-size:20px;font-weight:700;color:#1b3928">socially</div>
      <h1 style="margin:28px 0 12px;font-size:24px">Verify your email</h1>
      <p style="color:#59685e;line-height:1.6">Enter this code to finish creating your account:</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#1b3928">${otp}</p>
      <p style="color:#59685e;line-height:1.6">This code expires in 10 minutes. If you did not create a Socially account, you can ignore this email.</p>
    </td></tr></table>
  </td></tr></table>
</body></html>`.trim();

const sendCode = async (email: string): Promise<void> => {
  const otp = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const otpHash = hashOtp(email, otp);
  const sentAt = new Date();
  const expiresAt = new Date(sentAt.getTime() + OTP_LIFETIME_MS);
  const updated = await User.findOneAndUpdate(
    {
      email,
      emailVerified: false,
      $or: [
        { emailVerificationOtpSentAt: { $exists: false } },
        { emailVerificationOtpSentAt: { $lte: new Date(Date.now() - RESEND_COOLDOWN_MS) } },
      ],
    },
    {
      $set: {
        emailVerificationOtpHash: otpHash,
        emailVerificationOtpExpiresAt: expiresAt,
        emailVerificationOtpSentAt: sentAt,
        emailVerificationOtpAttempts: 0,
      },
    },
    { new: true }
  ).select("email");

  if (!updated) {
    const pending = await User.findOne({ email, emailVerified: false }).select(
      "emailVerificationOtpSentAt"
    );
    if (pending) {
      throw new AppError(429, "Please wait before requesting another verification code.");
    }
    return;
  }

  try {
    await emailService.sendEmail({
      to: email,
      subject: "Verify your Socially email",
      text: `Your Socially verification code is ${otp}. It expires in 10 minutes. If you did not create an account, ignore this email.`,
      html: buildOtpEmailHtml(otp),
    });
  } catch (error) {
    await User.updateOne(
      { _id: updated._id, emailVerificationOtpHash: otpHash },
      {
        $unset: {
          emailVerificationOtpHash: "",
          emailVerificationOtpExpiresAt: "",
          emailVerificationOtpSentAt: "",
        },
        $set: { emailVerificationOtpAttempts: 0 },
      }
    );
    console.error("Email verification delivery failed:", getEmailServiceErrorCode(error));
    throw new AppError(503, "Email verification is temporarily unavailable. Please try again later.");
  }
};

export const emailVerificationService = {
  async sendRegistrationCode(email: string): Promise<void> {
    await sendCode(email);
  },

  async resendCode(email: string): Promise<void> {
    // Unknown and already verified addresses receive the same public response.
    await sendCode(email);
  },

  async verifyCode(email: string, otp: string): Promise<void> {
    const now = new Date();
    const user = await User.findOne({ email, emailVerified: false })
      .select("+emailVerificationOtpHash +emailVerificationOtpExpiresAt +emailVerificationOtpAttempts");
    if (!user || !user.emailVerificationOtpHash ||
      !user.emailVerificationOtpExpiresAt ||
      user.emailVerificationOtpExpiresAt <= now ||
      (user.emailVerificationOtpAttempts ?? 0) >= MAX_ATTEMPTS) {
      throw new AppError(400, "The verification code is invalid or expired.");
    }

    const expected = Buffer.from(user.emailVerificationOtpHash, "hex");
    const received = Buffer.from(hashOtp(email, otp), "hex");
    if (expected.length !== 32 || received.length !== 32) {
      throw new AppError(400, "The verification code is invalid or expired.");
    }
    if (!timingSafeEqual(expected, received)) {
      await User.updateOne(
        {
          _id: user._id,
          emailVerified: false,
          emailVerificationOtpHash: user.emailVerificationOtpHash,
          emailVerificationOtpAttempts: { $lt: MAX_ATTEMPTS },
        },
        { $inc: { emailVerificationOtpAttempts: 1 } }
      );
      throw new AppError(400, "The verification code is invalid or expired.");
    }

    const verified = await User.updateOne(
      {
        _id: user._id,
        emailVerified: false,
        emailVerificationOtpHash: user.emailVerificationOtpHash,
        emailVerificationOtpExpiresAt: { $gt: now },
        emailVerificationOtpAttempts: { $lt: MAX_ATTEMPTS },
      },
      {
        $set: { emailVerified: true },
        $unset: {
          emailVerificationOtpHash: "",
          emailVerificationOtpExpiresAt: "",
          emailVerificationOtpSentAt: "",
        },
      }
    );
    if (verified.modifiedCount !== 1) {
      throw new AppError(400, "The verification code is invalid or expired.");
    }
    await User.updateOne({ _id: user._id }, { $set: { emailVerificationOtpAttempts: 0 } });
  },
};
