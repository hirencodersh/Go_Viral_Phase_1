import { z } from "zod";

export const uploadSignatureSchema = z.object({
  purpose: z.enum(["post-image", "post-video", "profile-photo"]),
});

export const uploadedAssetSchema = z.object({
  mediaUrl: z.string().url().max(2048),
  mediaPublicId: z.string().min(1).max(128),
});
