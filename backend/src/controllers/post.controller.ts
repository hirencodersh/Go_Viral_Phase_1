import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { postService } from "../services/post.service";
import {
  COPYRIGHT_TEXT,
  destroyUploadedAsset,
  verifyUploadedAsset,
} from "../services/cloudinary.service";
import { CONTENT_POLICY_TEXT, CONTENT_POLICY_VERSION } from "../services/contentPolicy";
import { getClientIp } from "../utils/clientIp";
import {
  createPostSchema,
  explorePostsQuerySchema,
  updatePostSchema,
} from "../validators/post.validation";

const cloudinaryPurpose = {
  image: "post-image",
  video: "post-video",
} as const;

const publicMediaUrl = (mediaUrl: string, req: Parameters<RequestHandler>[0]) => {
  if (/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
  const baseUrl = (
    process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`
  ).replace(/\/$/, "");
  return `${baseUrl}${mediaUrl.startsWith("/") ? "" : "/"}${mediaUrl}`;
};

const postForResponse = (
  post: Awaited<ReturnType<typeof postService.getFeed>>[number],
  req: Parameters<RequestHandler>[0]
) => ({
  ...post,
  mediaUrl: publicMediaUrl(post.mediaUrl, req),
  author: {
    ...post.author,
    profilePhoto: post.author.profilePhoto
      ? publicMediaUrl(post.author.profilePhoto, req)
      : "",
  },
});

export const getPosts = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  const posts = await postService.getFeed(req.auth.userId);
  res.status(200).json({
    success: true,
    message: "Posts fetched successfully",
    data: posts.map((post) => postForResponse(post, req)),
  });
});

export const getExplorePosts = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  const parsed = explorePostsQuerySchema.safeParse(req.query);
  if (!parsed.success) throw parsed.error;

  const page = await postService.getExploreFeed(
    parsed.data.limit,
    parsed.data.cursor,
    req.auth.userId
  );
  res.status(200).json({
    success: true,
    message: "Explore feed fetched successfully",
    data: {
      ...page,
      posts: page.posts.map((post) => postForResponse(post, req)),
    },
  });
});

export const getPost = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const post = await postService.getPost(req.params.postId, req.auth.userId);
  res.status(200).json({
    success: true,
    message: "Post fetched successfully",
    data: postForResponse(post, req),
  });
});

export const createPost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  const parsed = createPostSchema.safeParse(req.body);
  if (!parsed.success) throw parsed.error;

  const mediaUrl = await verifyUploadedAsset(
    req.auth.userId,
    cloudinaryPurpose[parsed.data.mediaType],
    parsed.data.mediaPublicId,
    parsed.data.mediaUrl
  );
  try {
    const clientIp = getClientIp(req);
    const post = await postService.createPost({
      authorId: req.auth.userId,
      mediaUrl,
      mediaType: parsed.data.mediaType,
      title: parsed.data.title,
      caption: parsed.data.caption,
      rightsAttestation: {
        userId: req.auth.userId,
        timestamp: new Date(),
        ip: clientIp,
        textVersion: COPYRIGHT_TEXT,
      },
      contentPolicyAttestation: {
        userId: new Types.ObjectId(req.auth.userId),
        consentStatus: true,
        timestamp: new Date(),
        ip: clientIp,
        text: CONTENT_POLICY_TEXT,
        textVersion: CONTENT_POLICY_VERSION,
      },
    });

    res.status(201).json({
      success: true,
      message: "Post published successfully",
      data: postForResponse(post, req),
    });
  } catch (error) {
    await destroyUploadedAsset(
      parsed.data.mediaPublicId,
      parsed.data.mediaType
    );
    throw error;
  }
});

export const likePost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await postService.setPostLike(
    req.params.postId,
    req.auth.userId,
    true
  );
  res.status(200).json({
    success: true,
    message: "Heat added to post",
    data,
  });
});

export const unlikePost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await postService.setPostLike(
    req.params.postId,
    req.auth.userId,
    false
  );
  res.status(200).json({
    success: true,
    message: "Heat removed from post",
    data,
  });
});

export const updatePost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  const parsed = updatePostSchema.safeParse(req.body);
  if (!parsed.success) throw parsed.error;

  const input: Parameters<typeof postService.updatePost>[2] = {
    title: parsed.data.title,
    caption: parsed.data.caption,
  };

  const post = await postService.updatePost(
    req.params.postId,
    req.auth.userId,
    input
  );
  res.status(200).json({
    success: true,
    message: "Post updated successfully",
    data: postForResponse(post, req),
  });
});

export const deletePost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  await postService.deletePost(req.params.postId, req.auth.userId);
  res.status(200).json({
    success: true,
    message: "Post deleted successfully",
    data: null,
  });
});
