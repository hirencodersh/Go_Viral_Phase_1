import { z } from "zod";
import { uploadedAssetSchema } from "./media.validation";

export const createPostSchema = uploadedAssetSchema.extend({
  title: z.string().trim().min(1, "Title is required").max(120),
  caption: z.string().trim().max(1000).default(""),
  mediaType: z.enum(["image", "video"]),
});

export const explorePostsQuerySchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
