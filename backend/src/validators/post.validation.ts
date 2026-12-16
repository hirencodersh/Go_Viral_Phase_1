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
  videoEdit: z.object({
    trimStart: z.number().finite().min(0),
    trimEnd: z.number().finite().positive(),
    coverTime: z.number().finite().min(0),
    soundEnabled: z.boolean(),
  }).strict().optional(),
  videoCoverImage: uploadedAssetSchema.optional(),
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
  if (input.videoEdit && input.mediaType !== "video") {
    context.addIssue({ code: "custom", path: ["videoEdit"], message: "Video editing options require a video upload" });
  }
  if (input.videoCoverImage && input.mediaType !== "video") {
    context.addIssue({ code: "custom", path: ["videoCoverImage"], message: "A custom cover image requires a video upload" });
  }
  if (input.videoEdit && (input.videoEdit.trimStart >= input.videoEdit.trimEnd || input.videoEdit.coverTime < input.videoEdit.trimStart || input.videoEdit.coverTime > input.videoEdit.trimEnd)) {
    context.addIssue({ code: "custom", path: ["videoEdit"], message: "Choose a valid video trim range and cover frame" });
  }
});

export const updatePostSchema = z.object({
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
  replacementVideo: uploadedAssetSchema.optional(),
  replacementImages: z.array(uploadedAssetSchema).min(1).max(5).optional(),
  copyrightConfirmed: z.literal(true).optional(),
}).strict().superRefine((input, context) => {
  if (input.replacementVideo && input.replacementImages?.length) {
    context.addIssue({
      code: "custom",
      path: ["replacementImages"],
      message: "Choose either replacement photos or a replacement video",
    });
  }
  if ((input.replacementVideo || input.replacementImages?.length) && !input.copyrightConfirmed) {
    context.addIssue({
      code: "custom",
      path: ["copyrightConfirmed"],
      message: "Copyright confirmation is required for replacement media",
    });
  }
});

export const explorePostsQuerySchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
