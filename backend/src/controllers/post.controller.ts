import type { RequestHandler } from "express";
import { Post } from "../models/Post";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { postService } from "../services/post.service";
import {
  COPYRIGHT_TEXT,
  destroyUploadedAsset,
  signedAuthenticatedImageUrl,
  signedAuthenticatedVideoUrl,
  verifyUploadedAsset,
  verifyUploadedVideo,
} from "../services/cloudinary.service";
import { getClientIp } from "../utils/clientIp";
import {
  enqueueMediaProcessing,
  MEDIA_QUEUE_UNAVAILABLE_MESSAGE,
} from "../services/mediaQueue";
import {
  createPostSchema,
  explorePostsQuerySchema,
  updatePostSchema,
} from "../validators/post.validation";
import { videoWatchSignalSchema } from "../validators/videoWatch.validation";
import { videoWatchService } from "../services/videoWatch.service";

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

const safeSignedImageUrl = (publicId?: string, originalUrl?: string) => {
  if (!publicId || !originalUrl) return undefined;
  try {
    return signedAuthenticatedImageUrl(publicId, originalUrl);
  } catch {
    return undefined;
  }
};

const safeSignedVideoUrl = (publicId?: string, originalUrl?: string) => {
  if (!publicId || !originalUrl) return undefined;
  try {
    return signedAuthenticatedVideoUrl(publicId, originalUrl);
  } catch {
    return undefined;
  }
};

const postForResponse = (
  post: Awaited<ReturnType<typeof postService.getFeed>>[number],
  req: Parameters<RequestHandler>[0]
) => {
  const {
    originalUrl,
    originalPublicId,
    videoCoverOriginalPublicId,
    mediaItems,
    ...rest
  } = post;
  const originalMediaUrl = post.mediaType === "video"
    ? safeSignedVideoUrl(originalPublicId, originalUrl)
    : safeSignedImageUrl(originalPublicId, originalUrl);

  return {
    ...rest,
    mediaUrl: publicMediaUrl(post.mediaUrl, req),
    ...(originalMediaUrl ? { originalMediaUrl } : {}),
    hasCustomVideoCover: Boolean(videoCoverOriginalPublicId),
    mediaItems: mediaItems?.map(({ originalUrl: itemOriginalUrl, originalPublicId: itemOriginalPublicId, ...item }) => {
      const itemOriginalMediaUrl = safeSignedImageUrl(itemOriginalPublicId, itemOriginalUrl);
      return {
        ...item,
        mediaUrl: publicMediaUrl(item.mediaUrl, req),
        profileGridUrl: item.profileGridUrl ? publicMediaUrl(item.profileGridUrl, req) : undefined,
        ...(itemOriginalMediaUrl ? { originalMediaUrl: itemOriginalMediaUrl } : {}),
      };
    }),
    profileGridUrl: post.profileGridUrl ? publicMediaUrl(post.profileGridUrl, req) : undefined,
    posterUrl: post.posterUrl ? publicMediaUrl(post.posterUrl, req) : undefined,
    author: {
      ...post.author,
      profilePhoto: post.author.profilePhoto
        ? publicMediaUrl(post.author.profilePhoto, req)
        : "",
    },
  };
};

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

  let mediaUrl: string;
  let videoMetadata: Awaited<ReturnType<typeof verifyUploadedVideo>> | undefined;
  let originalPublicId: string | undefined;
  let videoCoverOriginalUrl: string | undefined;
  let videoCoverOriginalPublicId: string | undefined;
  let mediaItems: Array<{ mediaUrl: string; originalUrl: string; originalPublicId: string; crop?: NonNullable<typeof parsed.data.crop> }> | undefined;
  const verifiedImageIds: string[] = [];

  if (parsed.data.mediaItems?.length) {
    mediaItems = [];
    try {
      for (const item of parsed.data.mediaItems) {
        const verifiedUrl = await verifyUploadedAsset(
          req.auth.userId,
          "post-image",
          item.mediaPublicId,
          item.mediaUrl
        );
        verifiedImageIds.push(item.mediaPublicId);
        mediaItems.push({
          mediaUrl: verifiedUrl,
          originalUrl: verifiedUrl,
          originalPublicId: item.mediaPublicId,
          ...(item.crop ? { crop: item.crop } : {}),
        });
      }
    } catch (error) {
      await Promise.all(verifiedImageIds.map((id) => destroyUploadedAsset(id, "image", "authenticated")));
      throw error;
    }
    mediaUrl = mediaItems[0].mediaUrl;
  } else {
    if (!parsed.data.mediaUrl || !parsed.data.mediaPublicId) {
      throw new AppError(400, "A media URL and public ID are required");
    }
    originalPublicId = parsed.data.mediaPublicId;
    videoMetadata = parsed.data.mediaType === "video"
      ? await verifyUploadedVideo(req.auth.userId, parsed.data.mediaPublicId, parsed.data.mediaUrl)
      : undefined;
    if (videoMetadata?.width && videoMetadata.height) {
      const sourceAspectRatio = videoMetadata.width / videoMetadata.height;
      if (sourceAspectRatio < 9 / 16 || sourceAspectRatio > 1.91) {
        await destroyUploadedAsset(originalPublicId, "video", "authenticated");
        throw new AppError(400, "Please upload a video between landscape 1.91:1 and vertical 9:16");
      }
    }
    mediaUrl = videoMetadata?.playbackUrl || await verifyUploadedAsset(
      req.auth.userId,
      cloudinaryPurpose[parsed.data.mediaType],
      parsed.data.mediaPublicId,
      parsed.data.mediaUrl
    );
  }
  if (parsed.data.videoCoverImage) {
    videoCoverOriginalPublicId = parsed.data.videoCoverImage.mediaPublicId;
    try {
      videoCoverOriginalUrl = await verifyUploadedAsset(
        req.auth.userId,
        "post-image",
        parsed.data.videoCoverImage.mediaPublicId,
        parsed.data.videoCoverImage.mediaUrl
      );
    } catch (error) {
      await Promise.all([
        originalPublicId && destroyUploadedAsset(originalPublicId, parsed.data.mediaType, "authenticated"),
        destroyUploadedAsset(videoCoverOriginalPublicId, "image", "authenticated"),
      ].filter(Boolean));
      throw error;
    }
  }
  const clientIp = getClientIp(req);
  let post: Awaited<ReturnType<typeof postService.createPost>>;
  try {
    post = await postService.createPost({
      authorId: req.auth.userId,
      mediaUrl,
      mediaType: parsed.data.mediaType,
      ...(mediaItems ? { mediaItems } : {}),
      publishImmediately: parsed.data.mediaType === "video",
      ...(videoMetadata ? { videoMetadata } : {}),
      ...(originalPublicId ? { originalPublicId } : {}),
      crop: parsed.data.crop,
      videoEdit: parsed.data.videoEdit,
      videoCoverOriginalUrl,
      videoCoverOriginalPublicId,
      title: parsed.data.title,
      caption: parsed.data.caption,
      rightsAttestation: {
        userId: req.auth.userId,
        timestamp: new Date(),
        ip: clientIp,
        textVersion: COPYRIGHT_TEXT,
      },
    });

  } catch (error) {
    await Promise.all((mediaItems?.length
      ? verifiedImageIds.map((id) => destroyUploadedAsset(id, "image", "authenticated"))
      : originalPublicId
        ? [destroyUploadedAsset(originalPublicId, parsed.data.mediaType, "authenticated"), ...(videoCoverOriginalPublicId ? [destroyUploadedAsset(videoCoverOriginalPublicId, "image", "authenticated")] : [])]
        : []).map((cleanup) => Promise.resolve(cleanup)));
    throw error;
  }
  let processingStatus = "VALIDATING";
  try {
    await enqueueMediaProcessing(post.id);
  } catch (error) {
    processingStatus = "FAILED";
    await Post.updateOne({ _id: post.id, author: req.auth.userId, status: { $in: ["processing", "active"] } }, {
      $set: { processingStatus, processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE },
    });
    console.error("Could not enqueue post media:", error instanceof Error ? error.message : "Unknown queue error");
  }
  res.status(202).json({
    success: true,
    message: processingStatus === "FAILED"
      ? "Media uploaded but processing could not start"
      : "Media uploaded; processing has started",
    data: {
      post: postForResponse({
        ...post,
        processingStatus,
        ...(processingStatus === "FAILED" ? { processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE } : {}),
      }, req),
      processingStatus,
    },
  });
});

export const getPostProcessingStatus = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  res.set("Cache-Control", "no-store");
  const post = await Post.findOne({ _id: req.params.postId, author: req.auth.userId }).select("processingStatus processingError status");
  if (!post) throw new AppError(404, "Post not found");
  res.status(200).json({ success: true, message: "Processing status fetched", data: {
    processingStatus: post.processingStatus || "READY",
    processingError: post.processingError || null,
    status: post.status,
  } });
});

export const retryPostProcessing = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const post = await Post.findOne({
    _id: req.params.postId,
    author: req.auth.userId,
    $or: [
      { status: "processing" },
      { status: "active", mediaType: "video" },
    ],
    processingStatus: { $in: ["FAILED", "UPLOADING"] },
  });
  if (!post) throw new AppError(404, "Failed post upload not found");
  post.processingStatus = "VALIDATING";
  post.processingError = undefined;
  await post.save();
  try {
    await enqueueMediaProcessing(post.id);
  } catch (error) {
    post.processingStatus = "FAILED";
    post.processingError = MEDIA_QUEUE_UNAVAILABLE_MESSAGE;
    await post.save();
    console.error("Could not enqueue post media retry:", error instanceof Error ? error.message : "Unknown queue error");
    throw new AppError(503, post.processingError);
  }
  res.status(202).json({ success: true, message: "Media processing restarted", data: { id: post.id, processingStatus: post.processingStatus } });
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

export const firePost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const data = await postService.firePost(req.params.postId, req.auth.userId);
  res.status(data.alreadyFired ? 200 : 201).json({
    success: true,
    message: data.alreadyFired ? "Post was already fired" : "Fire added to post",
    data,
  });
});

export const signalVideoWatch: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");
  const parsed = videoWatchSignalSchema.safeParse(req.body);
  if (!parsed.success) throw parsed.error;

  const data = await videoWatchService.signal(
    req.params.postId,
    req.auth.userId,
    parsed.data
  );
  res.status(200).json({
    success: true,
    message: "Video watch signal recorded",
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

  if (parsed.data.replacementVideo) {
    if (!/^[a-f\d]{24}$/i.test(req.params.postId)) {
      throw new AppError(400, "Invalid post ID");
    }
    const replacement = parsed.data.replacementVideo;
    const replacementCover = parsed.data.videoCoverImage;
    const cleanupReplacementUploads = async () => {
      await Promise.all([
        destroyUploadedAsset(replacement.mediaPublicId, "video", "authenticated"),
        ...(replacementCover
          ? [destroyUploadedAsset(replacementCover.mediaPublicId, "image", "authenticated")]
          : []),
      ]);
    };
    const current = await Post.findOne({
      _id: req.params.postId,
      author: req.auth.userId,
      status: { $in: ["active", "processing"] },
    }).select("mediaType originalPublicId videoCoverOriginalPublicId processedPublicId profileGridPublicId posterPublicId");
    if (!current) {
      await cleanupReplacementUploads();
      throw new AppError(404, "Post not found");
    }
    if (current.mediaType !== "video") {
      await cleanupReplacementUploads();
      throw new AppError(400, "Only video posts can be replaced with another video");
    }

    let replacementCommitted = false;
    let post: Awaited<ReturnType<typeof postService.updatePost>>;
    try {
      const video = await verifyUploadedVideo(
        req.auth.userId,
        replacement.mediaPublicId,
        replacement.mediaUrl
      );
      if (video.width && video.height) {
        const aspectRatio = video.width / video.height;
        if (aspectRatio < 9 / 16 || aspectRatio > 1.91) {
          throw new AppError(400, "Please upload a video between landscape 1.91:1 and vertical 9:16");
        }
      }
      input.replacementVideo = {
        mediaUrl: video.playbackUrl,
        originalUrl: video.originalUrl,
        originalPublicId: replacement.mediaPublicId,
        width: video.width,
        height: video.height,
        durationSeconds: video.durationSeconds,
        format: video.format,
      };
      if (parsed.data.videoEdit) input.videoEdit = parsed.data.videoEdit;
      if (replacementCover) {
        const coverUrl = await verifyUploadedAsset(
          req.auth.userId,
          "post-image",
          replacementCover.mediaPublicId,
          replacementCover.mediaUrl
        );
        input.videoCover = {
          url: coverUrl,
          publicId: replacementCover.mediaPublicId,
        };
      }
      input.rightsAttestation = {
        userId: req.auth.userId,
        timestamp: new Date(),
        ip: getClientIp(req),
        textVersion: COPYRIGHT_TEXT,
      };
      post = await postService.updatePost(req.params.postId, req.auth.userId, input);
      replacementCommitted = true;
    } catch (error) {
      if (!replacementCommitted) {
        await cleanupReplacementUploads();
      }
      throw error;
    }

    await Promise.all([
      current.originalPublicId && destroyUploadedAsset(current.originalPublicId, "video", "authenticated"),
      current.videoCoverOriginalPublicId && destroyUploadedAsset(current.videoCoverOriginalPublicId, "image", "authenticated"),
      current.processedPublicId && destroyUploadedAsset(current.processedPublicId, "video"),
      current.profileGridPublicId && destroyUploadedAsset(current.profileGridPublicId, "image"),
      current.posterPublicId && destroyUploadedAsset(current.posterPublicId, "image"),
    ].filter(Boolean));

    let processingStatus = "VALIDATING";
    try {
      await enqueueMediaProcessing(post.id);
    } catch (error) {
      processingStatus = "FAILED";
      await Post.updateOne({ _id: post.id, author: req.auth.userId, status: "processing" }, {
        $set: { processingStatus, processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE },
      });
      console.error("Could not enqueue replacement video:", error instanceof Error ? error.message : "Unknown queue error");
    }
    res.status(202).json({
      success: true,
      message: processingStatus === "FAILED"
        ? "Replacement video uploaded but processing could not start"
        : "Replacement video uploaded; processing has started",
      data: {
        post: postForResponse({
          ...post,
          processingStatus,
          ...(processingStatus === "FAILED" ? { processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE } : {}),
        }, req),
        processingStatus,
      },
    });
    return;
  }

  if (parsed.data.replacementImages?.length) {
    if (!/^[a-f\d]{24}$/i.test(req.params.postId)) {
      throw new AppError(400, "Invalid post ID");
    }
    const replacementImages = parsed.data.replacementImages;
    const current = await Post.findOne({
      _id: req.params.postId,
      author: req.auth.userId,
      status: { $in: ["active", "processing"] },
    }).select("mediaType originalPublicId mediaItems processedPublicId profileGridPublicId posterPublicId");
    if (!current) {
      await Promise.all(
        replacementImages.map((item) => destroyUploadedAsset(item.mediaPublicId, "image", "authenticated"))
      );
      throw new AppError(404, "Post not found");
    }
    if (current.mediaType !== "image") {
      await Promise.all(
        replacementImages.map((item) => destroyUploadedAsset(item.mediaPublicId, "image", "authenticated"))
      );
      throw new AppError(400, "Only photo posts can be replaced with photos");
    }

    const verifiedImages: Array<{ mediaUrl: string; originalUrl: string; originalPublicId: string }> = [];
    const verifiedIds: string[] = [];
    let replacementCommitted = false;
    let post: Awaited<ReturnType<typeof postService.updatePost>>;
    try {
      for (const item of replacementImages) {
        const originalUrl = await verifyUploadedAsset(
          req.auth.userId,
          "post-image",
          item.mediaPublicId,
          item.mediaUrl
        );
        verifiedIds.push(item.mediaPublicId);
        verifiedImages.push({
          mediaUrl: signedAuthenticatedImageUrl(item.mediaPublicId, originalUrl),
          originalUrl,
          originalPublicId: item.mediaPublicId,
        });
      }
      input.replacementImages = verifiedImages;
      if (parsed.data.crop !== undefined) input.crop = parsed.data.crop;
      if (parsed.data.mediaCrops !== undefined) input.mediaCrops = parsed.data.mediaCrops;
      input.rightsAttestation = {
        userId: req.auth.userId,
        timestamp: new Date(),
        ip: getClientIp(req),
        textVersion: COPYRIGHT_TEXT,
      };
      post = await postService.updatePost(req.params.postId, req.auth.userId, input);
      replacementCommitted = true;
    } catch (error) {
      if (!replacementCommitted) {
        const idsToClean = Array.from(
          new Set([
            ...verifiedIds,
            ...replacementImages.map((item) => item.mediaPublicId),
          ])
        );
        await Promise.all(
          idsToClean.map((id) => destroyUploadedAsset(id, "image", "authenticated"))
        );
      }
      throw error;
    }

    const previousItemCleanups = (current.mediaItems ?? []).flatMap((item) => [
      item.originalPublicId && destroyUploadedAsset(item.originalPublicId, "image", "authenticated"),
      item.processedPublicId && destroyUploadedAsset(item.processedPublicId, "image"),
      item.profileGridPublicId && destroyUploadedAsset(item.profileGridPublicId, "image"),
    ]);
    await Promise.all([
      current.originalPublicId && destroyUploadedAsset(current.originalPublicId, "image", "authenticated"),
      current.processedPublicId && destroyUploadedAsset(current.processedPublicId, "image"),
      current.profileGridPublicId && destroyUploadedAsset(current.profileGridPublicId, "image"),
      current.posterPublicId && destroyUploadedAsset(current.posterPublicId, "image"),
      ...previousItemCleanups,
    ].filter(Boolean));

    let processingStatus = "VALIDATING";
    try {
      await enqueueMediaProcessing(post.id);
    } catch (error) {
      processingStatus = "FAILED";
      await Post.updateOne({ _id: post.id, author: req.auth.userId, status: "processing" }, {
        $set: { processingStatus, processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE },
      });
      console.error("Could not enqueue replacement images:", error instanceof Error ? error.message : "Unknown queue error");
    }
    res.status(202).json({
      success: true,
      message: processingStatus === "FAILED"
        ? "Replacement photos uploaded but processing could not start"
        : "Replacement photos uploaded; processing has started",
      data: {
        post: postForResponse({
          ...post,
          processingStatus,
          ...(processingStatus === "FAILED" ? { processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE } : {}),
        }, req),
        processingStatus,
      },
    });
    return;
  }

  const isInPlaceEdit =
    parsed.data.crop !== undefined ||
    parsed.data.mediaCrops !== undefined ||
    parsed.data.videoEdit !== undefined ||
    parsed.data.videoCoverImage !== undefined ||
    parsed.data.removeVideoCover === true;

  if (isInPlaceEdit) {
    const uploadedCover = parsed.data.videoCoverImage;
    if (!/^[a-f\d]{24}$/i.test(req.params.postId)) {
      if (uploadedCover) {
        await destroyUploadedAsset(uploadedCover.mediaPublicId, "image", "authenticated");
      }
      throw new AppError(400, "Invalid post ID");
    }
    const current = await Post.findOne({
      _id: req.params.postId,
      author: req.auth.userId,
      status: { $in: ["active", "processing"] },
    }).select("mediaType originalUrl originalPublicId videoCoverOriginalPublicId videoTrimStart videoTrimEnd videoCoverTime videoSoundEnabled durationSeconds mediaItems");
    if (!current) {
      if (uploadedCover) {
        await destroyUploadedAsset(uploadedCover.mediaPublicId, "image", "authenticated");
      }
      throw new AppError(404, "Post not found");
    }

    const cleanupUploadedCover = async () => {
      if (uploadedCover) {
        await destroyUploadedAsset(uploadedCover.mediaPublicId, "image", "authenticated");
      }
    };

    const hasVideoOptions =
      parsed.data.videoEdit !== undefined ||
      parsed.data.videoCoverImage !== undefined ||
      parsed.data.removeVideoCover === true;
    if (hasVideoOptions && current.mediaType !== "video") {
      await cleanupUploadedCover();
      throw new AppError(400, "Video editing options require a video post");
    }

    const hasImageOptions =
      parsed.data.crop !== undefined || parsed.data.mediaCrops !== undefined;
    if (hasImageOptions) {
      if (current.mediaType !== "image") {
        await cleanupUploadedCover();
        throw new AppError(400, "Photo crop options require a photo post");
      }
      const isMultiImage = (current.mediaItems?.length ?? 0) > 1;
      if (isMultiImage && parsed.data.crop !== undefined) {
        await cleanupUploadedCover();
        throw new AppError(400, "Use per-photo crops for a multi-photo post");
      }
      if (!isMultiImage && parsed.data.mediaCrops !== undefined) {
        await cleanupUploadedCover();
        throw new AppError(400, "Per-photo crops are only supported for multi-photo posts");
      }
      if (
        isMultiImage &&
        parsed.data.mediaCrops !== undefined &&
        parsed.data.mediaCrops.length !== current.mediaItems?.length
      ) {
        await cleanupUploadedCover();
        throw new AppError(400, "Per-photo crops must match the number of photos");
      }
    }

    if (parsed.data.crop !== undefined) input.crop = parsed.data.crop;
    if (parsed.data.mediaCrops !== undefined) input.mediaCrops = parsed.data.mediaCrops;
    if (parsed.data.videoEdit) input.videoEdit = parsed.data.videoEdit;

    let newCoverPublicId: string | undefined;
    if (uploadedCover) {
      try {
        const coverUrl = await verifyUploadedAsset(
          req.auth.userId,
          "post-image",
          uploadedCover.mediaPublicId,
          uploadedCover.mediaUrl
        );
        input.videoCover = {
          url: coverUrl,
          publicId: uploadedCover.mediaPublicId,
        };
        newCoverPublicId = uploadedCover.mediaPublicId;
      } catch (error) {
        await cleanupUploadedCover();
        throw error;
      }
    } else if (parsed.data.removeVideoCover) {
      input.videoCover = null;
    }
    input.reprocessMedia = true;

    let post: Awaited<ReturnType<typeof postService.updatePost>>;
    try {
      post = await postService.updatePost(req.params.postId, req.auth.userId, input);
    } catch (error) {
      if (newCoverPublicId) {
        await destroyUploadedAsset(newCoverPublicId, "image", "authenticated");
      }
      throw error;
    }

    const previousCoverPublicId = current.videoCoverOriginalPublicId;
    if (
      previousCoverPublicId &&
      previousCoverPublicId !== newCoverPublicId &&
      input.videoCover !== undefined
    ) {
      await destroyUploadedAsset(previousCoverPublicId, "image", "authenticated");
    }

    let processingStatus = "VALIDATING";
    try {
      await enqueueMediaProcessing(post.id);
    } catch (error) {
      processingStatus = "FAILED";
      await Post.updateOne({ _id: post.id, author: req.auth.userId, status: "processing" }, {
        $set: { processingStatus, processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE },
      });
      console.error("Could not enqueue edited media:", error instanceof Error ? error.message : "Unknown queue error");
    }
    res.status(202).json({
      success: true,
      message: processingStatus === "FAILED"
        ? "Post edits were saved but processing could not start"
        : "Post edits saved; processing has started",
      data: {
        post: postForResponse({
          ...post,
          processingStatus,
          ...(processingStatus === "FAILED" ? { processingError: MEDIA_QUEUE_UNAVAILABLE_MESSAGE } : {}),
        }, req),
        processingStatus,
      },
    });
    return;
  }

  const post = await postService.updatePost(req.params.postId, req.auth.userId, input);
  res.status(200).json({
    success: true,
    message: "Post updated successfully",
    data: postForResponse(post, req),
  });
});

export const deletePost: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.auth) throw new AppError(401, "Authentication required");

  const media = await Post.findById(req.params.postId).select("author status originalPublicId videoCoverOriginalPublicId processedPublicId profileGridPublicId posterPublicId mediaType");
  await postService.deletePost(req.params.postId, req.auth.userId);
  if (media && media.author.toString() === req.auth.userId) {
    await Promise.all([
      media.originalPublicId && destroyUploadedAsset(media.originalPublicId, media.mediaType, "authenticated"),
      media.videoCoverOriginalPublicId && destroyUploadedAsset(media.videoCoverOriginalPublicId, "image", "authenticated"),
      media.processedPublicId && destroyUploadedAsset(media.processedPublicId, media.mediaType),
      media.profileGridPublicId && destroyUploadedAsset(media.profileGridPublicId, "image"),
      media.posterPublicId && destroyUploadedAsset(media.posterPublicId, "image"),
    ].filter(Boolean));
  }
  res.status(200).json({
    success: true,
    message: "Post deleted successfully",
    data: null,
  });
});
