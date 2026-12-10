import type { RequestHandler } from "express";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { profileService } from "../services/profile.service";
import { destroyUploadedAsset, verifyUploadedAsset } from "../services/cloudinary.service";
import { processProfilePhoto } from "../services/profilePhotoProcessor";
import { uploadedAssetSchema } from "../validators/media.validation";
import { followService } from "../services/follow.service";
import { postService } from "../services/post.service";
import { getClientIp } from "../utils/clientIp";

const profilePhotoUrl = (storageKey: string, req: Parameters<RequestHandler>[0]) => {
  if (!storageKey) return "";
  if (/^https?:\/\//i.test(storageKey)) return storageKey;
  const baseUrl = (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
  return `${baseUrl}${storageKey.startsWith("/") ? "" : "/"}${storageKey}`;
};

const responseProfile = (profile: Awaited<ReturnType<typeof profileService.getProfile>>, req: Parameters<RequestHandler>[0]) => ({
  ...profile,
  profilePhoto: profilePhotoUrl(profile.profilePhoto, req),
});

export const getProfile = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const profile = await profileService.getProfile(req.auth.userId);
  res.status(200).json({
    success: true,
    message: "Profile fetched successfully",
    data: responseProfile(profile, req),
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const profile = await profileService.updateProfile(req.auth.userId, req.body);
  res.status(200).json({
    success: true,
    message: "Profile updated successfully",
    data: responseProfile(profile, req),
  });
});

export const updateRoles = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const profile = await profileService.updateRoles(
    req.auth.userId,
    req.body.roles,
    req.body.contentPolicyConfirmed === true,
    getClientIp(req)
  );
  res.status(200).json({
    success: true,
    message: "Account type updated successfully",
    data: responseProfile(profile, req),
  });
});

export const uploadProfilePhoto = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const parsed = uploadedAssetSchema.safeParse(req.body);
  if (!parsed.success) throw parsed.error;

  const originalUrl = await verifyUploadedAsset(
    req.auth.userId,
    "profile-photo",
    parsed.data.mediaPublicId,
    parsed.data.mediaUrl
  );
  let derivative: Awaited<ReturnType<typeof processProfilePhoto>> | undefined;
  try {
    derivative = await processProfilePhoto(req.auth.userId, parsed.data.mediaPublicId, originalUrl);
    const profile = await profileService.updatePhoto(req.auth.userId, derivative.secureUrl);
    await destroyUploadedAsset(parsed.data.mediaPublicId, "image", "authenticated");
    res.status(200).json({
      success: true,
      message: "Profile photo uploaded successfully",
      data: responseProfile(profile, req),
    });
  } catch (error) {
    await Promise.all([
      destroyUploadedAsset(parsed.data.mediaPublicId, "image", "authenticated"),
      derivative && destroyUploadedAsset(derivative.publicId, "image"),
    ].filter(Boolean));
    throw error;
  }
});

export const getPublicProfile = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const profile = await profileService.getPublicProfile(
    req.auth.userId,
    req.params.userId
  );
  res.status(200).json({
    success: true,
    message: "Profile fetched successfully",
    data: {
      ...profile,
      profilePhoto: profilePhotoUrl(profile.profilePhoto, req),
    },
  });
});

export const getUserPosts = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const posts = await postService.getPostsByAuthor(
    req.params.userId,
    req.auth.userId
  );
  res.status(200).json({
    success: true,
    message: "User posts fetched successfully",
    data: posts.map((post) => ({
      ...post,
      mediaUrl: profilePhotoUrl(post.mediaUrl, req),
      profileGridUrl: post.profileGridUrl ? profilePhotoUrl(post.profileGridUrl, req) : undefined,
      posterUrl: post.posterUrl ? profilePhotoUrl(post.posterUrl, req) : undefined,
      author: {
        ...post.author,
        profilePhoto: post.author.profilePhoto
          ? profilePhotoUrl(post.author.profilePhoto, req)
          : "",
      },
    })),
  });
});

export const followUser = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await followService.follow(req.auth.userId, req.params.userId);
  res.status(200).json({
    success: true,
    message: "Creator followed successfully",
    data,
  });
});

export const unfollowUser = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await followService.unfollow(req.auth.userId, req.params.userId);
  res.status(200).json({
    success: true,
    message: "Creator unfollowed successfully",
    data,
  });
});

export const getFollowStatus = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await followService.getStatus(req.auth.userId, req.params.userId);
  res.status(200).json({
    success: true,
    message: "Follow status fetched successfully",
    data,
  });
});

export const getFollowers = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await followService.getFollowers(req.auth.userId, req.params.userId);
  res.status(200).json({
    success: true,
    message: "Followers fetched successfully",
    data,
  });
});

export const getFollowing = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await followService.getFollowing(req.auth.userId, req.params.userId);
  res.status(200).json({
    success: true,
    message: "Following fetched successfully",
    data,
  });
});
