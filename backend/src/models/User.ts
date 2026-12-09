import mongoose, { Schema } from "mongoose";

const creatorContentPolicyConsentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    consentStatus: { type: Boolean, required: true },
    timestamp: { type: Date, required: true },
    ip: { type: String, required: true, trim: true, maxlength: 128 },
    text: { type: String, required: true, trim: true, maxlength: 256 },
    textVersion: { type: String, required: true, trim: true, maxlength: 64 },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    emailVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    emailVerificationOtpHash: {
      type: String,
      select: false,
    },
    emailVerificationOtpExpiresAt: {
      type: Date,
      select: false,
    },
    emailVerificationOtpSentAt: {
      type: Date,
      select: false,
    },
    emailVerificationOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    dateOfBirth: {
      type: Date,
      required: true,
    },
    termsAccepted: {
      type: Boolean,
      required: true,
      default: false,
    },
    termsAcceptedAt: {
      type: Date,
      required: true,
    },
    termsVersion: {
      type: String,
      required: true,
    },
    creatorContentPolicyConsent: {
      type: creatorContentPolicyConsentSchema,
      required: false,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    passwordResetTokenHash: {
      type: String,
      select: false,
    },
    passwordResetExpiresAt: {
      type: Date,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ email: 1 }, { unique: true, name: "email_unique" });
userSchema.virtual("profile", {
  ref: "Profile",
  localField: "_id",
  foreignField: "user",
  justOne: true,
});

export const User = mongoose.model("User", userSchema);
