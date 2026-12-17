import { z } from "zod";
import { uploadedAssetSchema } from "./media.validation";

export const cropInstructionSchema = z.object({
  x: z.number().finite().min(0),
  y: z.number().finite().min(0),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  aspectRatio: z.number().finite().positive(),
}).strict();

export const videoEditSchema = z.object({
  trimStart: z.number().finite().min(0),
  trimEnd: z.number().finite().positive(),
  coverTime: z.number().finite().min(0),
  soundEnabled: z.boolean(),
}).strict();

const imageItemSchema = uploadedAssetSchema.extend({
  crop: cropInstructionSchema.optional(),
}).strict();

const videoEditRangeIsValid = (videoEdit: z.infer<typeof videoEditSchema>) =>
  videoEdit.trimStart < videoEdit.trimEnd &&
  videoEdit.coverTime >= videoEdit.trimStart &&
  videoEdit.coverTime <= videoEdit.trimEnd;

export const createPostSchema = z.object({
  mediaUrl: z.string().url().max(2048).optional(),
  mediaPublicId: z.string().min(1).max(128).optional(),
  mediaItems: z.array(imageItemSchema).min(1).max(5).optional(),
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
  mediaType: z.enum(["image", "video"]),
  crop: cropInstructionSchema.optional(),
  videoEdit: videoEditSchema.optional(),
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
  if (input.videoEdit && !videoEditRangeIsValid(input.videoEdit)) {
    context.addIssue({ code: "custom", path: ["videoEdit"], message: "Choose a valid video trim range and cover frame" });
  }
});

export const updatePostSchema = z.object({
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
  replacementVideo: uploadedAssetSchema.optional(),
  replacementImages: z.array(uploadedAssetSchema).min(1).max(5).optional(),
  crop: cropInstructionSchema.nullable().optional(),
  mediaCrops: z.array(cropInstructionSchema.nullable()).min(1).max(5).optional(),
  videoEdit: videoEditSchema.optional(),
  videoCoverImage: uploadedAssetSchema.optional(),
  removeVideoCover: z.boolean().optional(),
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
  if (input.crop !== undefined && input.mediaCrops !== undefined) {
    context.addIssue({
      code: "custom",
      path: ["mediaCrops"],
      message: "Choose either a single photo crop or per-photo crops",
    });
  }
  if (input.videoCoverImage && input.removeVideoCover) {
    context.addIssue({
      code: "custom",
      path: ["removeVideoCover"],
      message: "Choose either a new video cover or remove the current cover",
    });
  }
  if (input.videoEdit && !videoEditRangeIsValid(input.videoEdit)) {
    context.addIssue({
      code: "custom",
      path: ["videoEdit"],
      message: "Choose a valid video trim range and cover frame",
    });
  }
  if (input.replacementVideo) {
    if (input.crop !== undefined || input.mediaCrops !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["crop"],
        message: "Photo crops cannot be applied to a replacement video",
      });
    }
    if (input.removeVideoCover) {
      context.addIssue({
        code: "custom",
        path: ["removeVideoCover"],
        message: "A replacement video has no previous cover to remove",
      });
    }
  }
  if (input.replacementImages?.length) {
    if (input.videoEdit || input.videoCoverImage || input.removeVideoCover) {
      context.addIssue({
        code: "custom",
        path: ["replacementImages"],
        message: "Video options cannot be applied to replacement photos",
      });
    }
    if (
      input.mediaCrops !== undefined &&
      input.mediaCrops.length !== input.replacementImages.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["mediaCrops"],
        message: "Per-photo crops must match the number of replacement photos",
      });
    }
  }
});

export const explorePostsQuerySchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
