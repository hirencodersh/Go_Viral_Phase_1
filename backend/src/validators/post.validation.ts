import { z } from "zod";
import { uploadedAssetSchema } from "./media.validation";

const imageItemSchema = uploadedAssetSchema.extend({
  crop: z.object({
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
    aspectRatio: z.number().finite().positive(),
  }).strict().optional(),
}).strict();

export const createPostSchema = z.object({
  mediaUrl: z.string().url().max(2048).optional(),
  mediaPublicId: z.string().min(1).max(128).optional(),
  mediaItems: z.array(imageItemSchema).min(1).max(5).optional(),
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
  mediaType: z.enum(["image", "video"]),
  crop: z.object({
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
    aspectRatio: z.number().finite().positive(),
  }).strict().optional(),
  copyrightConfirmed: z.literal(true, {
    error: "Copyright confirmation is required",
  }),
  // Older clients sent this second acknowledgement. Keep accepting it while
  // they roll forward; copyrightConfirmed remains the required attestation.
  contentPolicyConfirmed: z.literal(true).optional(),
}).strict().superRefine((input, context) => {
  const hasPrimaryAsset = Boolean(input.mediaUrl && input.mediaPublicId);
  if (input.mediaItems?.length) {
    if (input.mediaType !== "image") {
      context.addIssue({ code: "custom", path: ["mediaItems"], message: "Multiple uploads are only supported for images" });
    }
    if (hasPrimaryAsset) {
      context.addIssue({ code: "custom", path: ["mediaUrl"], message: "Use either mediaItems or a single media asset" });
    }
  } else if (!hasPrimaryAsset) {
    context.addIssue({ code: "custom", path: ["mediaUrl"], message: "A media URL and public ID are required" });
  }
  if (Boolean(input.mediaUrl) !== Boolean(input.mediaPublicId)) {
    context.addIssue({ code: "custom", path: ["mediaPublicId"], message: "A media URL and public ID must be provided together" });
  }
});

export const updatePostSchema = z.object({
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
}).strict();

export const explorePostsQuerySchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
