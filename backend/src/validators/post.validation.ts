import { z } from "zod";
import { uploadedAssetSchema } from "./media.validation";

export const createPostSchema = uploadedAssetSchema.extend({
  title: z.string().trim().min(1, "Title is required").max(100),
  caption: z.string().trim().min(1, "Caption is required").max(500),
  mediaType: z.enum(["image", "video"]),
});

export const updatePostSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(100),
  caption: z.string().trim().min(1, "Caption is required").max(500),
  mediaUrl: z.string().url().max(2048).optional(),
  mediaPublicId: z.string().min(1).max(128).optional(),
  mediaType: z.enum(["image", "video"]).optional(),
}).superRefine((value, context) => {
  const mediaFields = [
    value.mediaUrl,
    value.mediaPublicId,
    value.mediaType,
  ];
  const mediaFieldCount = mediaFields.filter((field) => field !== undefined).length;

  if (mediaFieldCount !== 0 && mediaFieldCount !== mediaFields.length) {
    context.addIssue({
      code: "custom",
      message: "Media URL, public ID, and type must be provided together",
      path: ["mediaUrl"],
    });
  }
});

export const explorePostsQuerySchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
