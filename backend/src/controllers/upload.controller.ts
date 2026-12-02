import type { RequestHandler } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import { createUploadSignature } from "../services/cloudinary.service";
import { assertCreatorRole } from "../services/roleAuthorization.service";
import { uploadSignatureSchema } from "../validators/media.validation";

export const createMediaUploadSignature: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.auth) throw new AppError(401, "Authentication required");

    const parsed = uploadSignatureSchema.safeParse(req.body);
    if (!parsed.success) throw parsed.error;

    if (parsed.data.purpose !== "profile-photo") {
      await assertCreatorRole(req.auth.userId);
    }

    res.set("Cache-Control", "no-store");
    res.status(200).json({
      success: true,
      message: "Media upload signature created",
      data: createUploadSignature(req.auth.userId, parsed.data.purpose),
    });
  }
);