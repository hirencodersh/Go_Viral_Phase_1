import { z } from "zod";
import type { RequestHandler } from "express";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { postService } from "../services/post.service";
import { profileService } from "../services/profile.service";

const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
});

const publicMediaUrl = (mediaUrl: string, req: Parameters<RequestHandler>[0]) => {
  if (/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
  const baseUrl = (
    process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`
  ).replace(/\/$/, "");
  return `${baseUrl}${mediaUrl.startsWith("/") ? "" : "/"}${mediaUrl}`;
};

export const search = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  const parsed = searchQuerySchema.safeParse(req.query);
  if (!parsed.success) throw parsed.error;

  const [users, posts] = await Promise.all([
    profileService.searchUsers(parsed.data.q),
    postService.searchPosts(parsed.data.q, req.auth.userId),
  ]);

  res.status(200).json({
    success: true,
    message: "Search completed",
    data: {
      users,
      posts: posts.map((post) => ({
        ...post,
        mediaUrl: publicMediaUrl(post.mediaUrl, req),
      })),
    },
  });
});
