import { z } from "zod";
import { uploadedAssetSchema } from "./media.validation";

export const createPostSchema = uploadedAssetSchema.extend({
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
  mediaType: z.enum(["image", "video"]),
  copyrightConfirmed: z.literal(true, {
    error: "Copyright confirmation is required",
  }),
  contentPolicyConfirmed: z.literal(true, {
    error: "Content policy confirmation is required",
  }),
});

export const updatePostSchema = z.object({
  title: z.string().trim().max(100).optional(),
  caption: z.string().trim().max(2200).optional().default(""),
}).strict();

export const explorePostsQuerySchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
