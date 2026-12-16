import { Types, type FilterQuery } from "mongoose";
import { z } from "zod";
import "../models/Profile";
import { Post, type PostMediaItemRecord, type PostMediaType, type PostRecord } from "../models/Post";
import { PostLike } from "../models/PostLike";
import { AppError } from "../utils/AppError";

interface CreatePostInput {
  authorId: string;
  mediaUrl: string;
  mediaType: PostMediaType;
  mediaItems?: PostMediaItemRecord[];
  publishImmediately?: boolean;
  videoMetadata?: { width?: number; height?: number; durationSeconds?: number; format: string };
  originalPublicId?: string;
  crop?: { x: number; y: number; width: number; height: number; aspectRatio: number };
  videoEdit?: { trimStart: number; trimEnd: number; coverTime: number; soundEnabled: boolean };
  videoCoverOriginalUrl?: string;
  videoCoverOriginalPublicId?: string;
  title?: string;
  caption: string;
  rightsAttestation?: {
    userId: string;
    timestamp: Date;
    ip: string;
    textVersion: string;
  };
}

interface UpdatePostInput {
  title?: string;
  caption: string;
  rightsAttestation?: {
    userId: string;
    timestamp: Date;
    ip: string;
    textVersion: string;
  };
  replacementVideo?: {
    mediaUrl: string;
    originalUrl: string;
    originalPublicId: string;
    width?: number;
    height?: number;
    durationSeconds?: number;
    format: string;
  };
  replacementImages?: Array<{
    mediaUrl: string;
    originalUrl: string;
    originalPublicId: string;
  }>;
}

interface PopulatedAuthor {
  _id: Types.ObjectId;
  profile: {
    username: string;
    fullName: string;
    profilePhoto: string;
    roles: ("fan" | "creator")[];
  } | null;
}

interface PostEntry {
  id: string;
  title: string;
  caption: string;
  hashtags: string[];
  engagementCredits: number;
  isLiked: boolean;
  mediaUrl: string;
  mediaType: PostMediaType;
  mediaItems?: Array<{
    mediaUrl: string;
    profileGridUrl?: string;
    width?: number;
    height?: number;
    aspectRatio?: number;
    format?: string;
  }>;
  profileGridUrl?: string;
  posterUrl?: string;
  videoCoverOriginalUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  durationSeconds?: number;
  format?: string;
  processingStatus?: string;
  processingError?: string;
  status?: "processing" | "active";
  createdAt: string;
  author: {
    id: string;
    username: string;
    fullName: string;
    profilePhoto: string;
    roles: ("fan" | "creator")[];
  };
}

interface ExploreFeedPage {
  posts: PostEntry[];
  nextCursor: string | null;
}

export const extractHashtags = (caption: string): string[] => {
  const matches = caption.matchAll(/(^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu);
  const hashtags: string[] = [];
  const seen = new Set<string>();

  for (const match of matches) {
    const hashtag = match[2];
    const normalized = hashtag.toLocaleLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      hashtags.push(hashtag);
    }
  }

  return hashtags;
};

const removeHashtags = (caption: string): string =>
  caption
    .replace(/(^|[^\p{L}\p{N}_])#[\p{L}\p{N}_]+/gu, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const cursorPayloadSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  createdAt: z.string().datetime(),
});

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const encodeCursor = (post: PostEntry): string =>
  Buffer.from(
    JSON.stringify({ id: post.id, createdAt: post.createdAt })
  ).toString("base64url");

const decodeCursor = (cursor: string) => {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new AppError(400, "Invalid post feed cursor");
  }

  const parsed = cursorPayloadSchema.safeParse(payload);
  if (!parsed.success) throw new AppError(400, "Invalid post feed cursor");
  return parsed.data;
};

const toPostEntry = (post: {
  _id: Types.ObjectId;
  author: PopulatedAuthor | null;
  title?: string;
  caption: string;
  hashtags: string[];
  engagementCredits?: number;
  mediaUrl: string;
  processedUrl?: string;
  mediaType: PostMediaType;
  mediaItems?: PostMediaItemRecord[];
  profileGridUrl?: string;
  posterUrl?: string;
  videoCoverOriginalUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  durationSeconds?: number;
  format?: string;
  processingStatus?: string;
  processingError?: string;
  status: "processing" | "active" | "deleted";
  createdAt: Date;
}): PostEntry => {
  if (!post.author?.profile) {
    throw new AppError(500, "Post author is unavailable");
  }
  const author = post.author.profile;

  return {
    id: post._id.toString(),
    title: post.title || "",
    caption: removeHashtags(post.caption),
    hashtags: post.hashtags || [],
    engagementCredits: post.engagementCredits || 0,
    isLiked: false,
    mediaUrl: post.processedUrl || post.mediaUrl,
    mediaType: post.mediaType,
    mediaItems: post.mediaItems?.map((item) => ({
      mediaUrl: item.processedUrl || item.mediaUrl,
      profileGridUrl: item.profileGridUrl,
      width: item.width,
      height: item.height,
      aspectRatio: item.aspectRatio,
      format: item.format,
    })),
    profileGridUrl: post.profileGridUrl,
    posterUrl: post.posterUrl || post.videoCoverOriginalUrl,
    width: post.width,
    height: post.height,
    aspectRatio: post.aspectRatio,
    durationSeconds: post.durationSeconds,
    format: post.format,
    processingStatus: post.processingStatus,
    processingError: post.processingError,
    status: post.status === "active" ? "active" : "processing",
    createdAt: post.createdAt.toISOString(),
    author: {
      id: post.author._id.toString(),
      username: author.username,
      fullName: author.fullName,
      profilePhoto: author.profilePhoto || "",
      roles: author.roles || ["fan"],
    },
  };
};

const authorPopulation = {
  path: "author",
  select: "_id",
  populate: {
    path: "profile",
    select: "user username fullName profilePhoto roles",
  },
};

const getPostId = (postId: string): Types.ObjectId => {
  if (!/^[a-f\d]{24}$/i.test(postId)) {
    throw new AppError(400, "Invalid post ID");
  }
  return new Types.ObjectId(postId);
};

const getUserId = (userId: string): Types.ObjectId => {
  if (!/^[a-f\d]{24}$/i.test(userId)) {
    throw new AppError(400, "Invalid user ID");
  }
  return new Types.ObjectId(userId);
};

const addLikeState = async (
  posts: PostEntry[],
  viewerId: string
): Promise<PostEntry[]> => {
  if (posts.length === 0) return posts;

  const postIds = posts.map((post) => new Types.ObjectId(post.id));
  const viewerObjectId = getUserId(viewerId);
  const [likeCounts, viewerLikes] = await Promise.all([
    PostLike.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { post: { $in: postIds } } },
      { $group: { _id: "$post", count: { $sum: 1 } } },
    ]),
    PostLike.find({
      post: { $in: postIds },
      user: viewerObjectId,
    }).select("post"),
  ]);
  const countsByPostId = new Map(
    likeCounts.map((like) => [like._id.toString(), like.count])
  );
  const likedPostIds = new Set(
    viewerLikes.map((like) => like.post.toString())
  );

  return posts.map((post) => ({
    ...post,
    engagementCredits:
      post.engagementCredits + (countsByPostId.get(post.id) || 0),
    isLiked: likedPostIds.has(post.id),
  }));
};

export const postService = {
  async createPost(input: CreatePostInput): Promise<PostEntry> {
    const hasOriginalMedia = Boolean(input.originalPublicId || input.mediaItems?.length);
    const post = await Post.create({
      author: new Types.ObjectId(input.authorId),
      mediaUrl: input.mediaUrl,
      mediaType: input.mediaType,
      ...(input.mediaItems?.length ? { mediaItems: input.mediaItems } : {}),
      ...(input.videoMetadata || {}),
      ...(input.originalPublicId ? {
        originalPublicId: input.originalPublicId,
        originalUrl: input.mediaUrl,
        crop: input.crop,
      ...(input.videoEdit ? {
        videoTrimStart: input.videoEdit.trimStart,
        videoTrimEnd: input.videoEdit.trimEnd,
        videoCoverTime: input.videoEdit.coverTime,
        videoSoundEnabled: input.videoEdit.soundEnabled,
      } : {}),
      ...(input.videoCoverOriginalUrl && input.videoCoverOriginalPublicId ? {
        videoCoverOriginalUrl: input.videoCoverOriginalUrl,
        videoCoverOriginalPublicId: input.videoCoverOriginalPublicId,
      } : {}),
      } : {}),
      ...(hasOriginalMedia ? {
        processingStatus: input.publishImmediately ? "VALIDATING" : "UPLOADING",
      } : {}),
      title: input.title || "",
      caption: removeHashtags(input.caption),
      hashtags: extractHashtags(input.caption),
      engagementCredits: 0,
      rightsAttestation: input.rightsAttestation
        ? {
            userId: new Types.ObjectId(input.rightsAttestation.userId),
            timestamp: input.rightsAttestation.timestamp,
            ip: input.rightsAttestation.ip,
            textVersion: input.rightsAttestation.textVersion,
          }
        : undefined,
      status: hasOriginalMedia ? "processing" : "active",
    });
    const populated = await post.populate<{ author: PopulatedAuthor | null }>(
      authorPopulation
    );
    return toPostEntry(populated);
  },

  async updatePost(
    postId: string,
    authorId: string,
    input: UpdatePostInput
  ): Promise<PostEntry> {
    const $set: Record<string, unknown> = {
      caption: removeHashtags(input.caption),
      hashtags: extractHashtags(input.caption),
    };
    if (input.title !== undefined) $set.title = input.title;
    if (input.rightsAttestation) {
      $set.rightsAttestation = {
        userId: new Types.ObjectId(input.rightsAttestation.userId),
        timestamp: input.rightsAttestation.timestamp,
        ip: input.rightsAttestation.ip,
        textVersion: input.rightsAttestation.textVersion,
      };
    }
    const $unset: Record<string, 1> = {};
    if (input.replacementVideo) {
      const video = input.replacementVideo;
      Object.assign($set, {
        mediaUrl: video.mediaUrl,
        mediaType: "video",
        originalUrl: video.originalUrl,
        originalPublicId: video.originalPublicId,
        processingStatus: "VALIDATING",
        processingError: "",
        status: "processing",
        videoTrimStart: 0,
        videoSoundEnabled: true,
        ...(video.width ? { width: video.width } : {}),
        ...(video.height ? { height: video.height } : {}),
        ...(video.durationSeconds ? { durationSeconds: video.durationSeconds, videoTrimEnd: video.durationSeconds } : {}),
        ...(video.format ? { format: video.format } : {}),
      });
      Object.assign($unset, {
        processedUrl: 1,
        processedPublicId: 1,
        profileGridUrl: 1,
        profileGridPublicId: 1,
        posterUrl: 1,
        posterPublicId: 1,
        videoCoverOriginalUrl: 1,
        videoCoverOriginalPublicId: 1,
        videoCoverTime: 1,
        crop: 1,
        ...(video.width ? {} : { width: 1 }),
        ...(video.height ? {} : { height: 1 }),
        ...(video.durationSeconds ? {} : { durationSeconds: 1, videoTrimEnd: 1 }),
        ...(video.format ? {} : { format: 1 }),
      });
    } else if (input.replacementImages?.length) {
      const images = input.replacementImages;
      Object.assign($set, {
        mediaUrl: images[0].mediaUrl,
        mediaType: "image",
        processingStatus: "VALIDATING",
        processingError: "",
        status: "processing",
        ...(images.length === 1
          ? {
              originalUrl: images[0].originalUrl,
              originalPublicId: images[0].originalPublicId,
            }
          : {
              mediaItems: images,
            }),
      });
      Object.assign($unset, {
        ...(images.length === 1
          ? { mediaItems: 1 }
          : { originalUrl: 1, originalPublicId: 1 }),
        processedUrl: 1,
        processedPublicId: 1,
        profileGridUrl: 1,
        profileGridPublicId: 1,
        posterUrl: 1,
        posterPublicId: 1,
        crop: 1,
        width: 1,
        height: 1,
        aspectRatio: 1,
        format: 1,
      });
    }
    const post = await Post.findOneAndUpdate(
      {
        _id: getPostId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { new: true, runValidators: true }
    ).populate<{ author: PopulatedAuthor | null }>(authorPopulation);

    if (!post) throw new AppError(404, "Post not found");
    const [entry] = await addLikeState([toPostEntry(post)], authorId);
    return entry;
  },

  async setPostLike(
    postId: string,
    userId: string,
    isLiked: boolean
  ): Promise<{ isLiked: boolean; engagementCredits: number }> {
    const postObjectId = getPostId(postId);
    const userObjectId = getUserId(userId);
    const post = await Post.findOne({ _id: postObjectId }).select("author status engagementCredits");
    if (!post) throw new AppError(404, "Post not found");
    if (post.status && post.status !== "active") {
      throw new AppError(409, "This post is still being processed and cannot receive Heat yet");
    }
    if (isLiked && post.author?.toString() === userObjectId.toString()) {
      throw new AppError(403, "You cannot add Heat to your own post");
    }

    if (isLiked) {
      try {
        await PostLike.updateOne(
          { post: postObjectId, user: userObjectId },
          { $setOnInsert: { post: postObjectId, user: userObjectId } },
          { upsert: true }
        );
      } catch (error) {
        if (
          typeof error !== "object" ||
          error === null ||
          !("code" in error) ||
          error.code !== 11000
        ) {
          throw error;
        }
      }
    } else {
      await PostLike.deleteOne({ post: postObjectId, user: userObjectId });
    }

    const likeCount = await PostLike.countDocuments({ post: postObjectId });
    return {
      isLiked,
      engagementCredits: (post.engagementCredits || 0) + likeCount,
    };
  },

  async deletePost(postId: string, authorId: string): Promise<void> {
    const post = await Post.findById(getPostId(postId)).select("author status");
    if (!post) throw new AppError(404, "Post not found");
    if (post.author.toString() !== authorId) {
      throw new AppError(403, "You can only delete your own posts");
    }

    // Treat a retry for an already deleted post as success. Profile feeds can
    // still contain a cached copy until they refresh.
    if (post.status === "deleted") return;

    await Post.updateOne(
      { _id: post._id, author: new Types.ObjectId(authorId), status: { $in: ["active", "processing"] } },
      { $set: { status: "deleted" } }
    );
  },

  async getFeed(viewerId: string): Promise<PostEntry[]> {
    const posts = await Post.find({
      $or: [
        { status: "active" },
        { author: new Types.ObjectId(viewerId), status: "processing" },
      ],
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .populate<{ author: PopulatedAuthor | null }>(authorPopulation);

    return addLikeState(posts.map(toPostEntry), viewerId);
  },

  async getExploreFeed(
    limit: number,
    cursor: string | undefined,
    viewerId: string
  ): Promise<ExploreFeedPage> {
    const filter: FilterQuery<PostRecord> = { status: "active" };
    if (cursor) {
      const position = decodeCursor(cursor);
      const createdAt = new Date(position.createdAt);
      filter.$or = [
        { createdAt: { $lt: createdAt } },
        {
          createdAt,
          _id: { $lt: new Types.ObjectId(position.id) },
        },
      ];
    }

    const records = await Post.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate<{ author: PopulatedAuthor | null }>(authorPopulation);
    const hasMore = records.length > limit;
    const posts = await addLikeState(
      records.slice(0, limit).map(toPostEntry),
      viewerId
    );

    return {
      posts,
      nextCursor: hasMore && posts.length > 0
        ? encodeCursor(posts[posts.length - 1])
        : null,
    };
  },

  async getPostsByAuthor(authorId: string, viewerId: string): Promise<PostEntry[]> {
    if (!/^[a-f\d]{24}$/i.test(authorId)) {
      throw new AppError(400, "Invalid user ID");
    }
    const isOwnProfile = authorId === viewerId;
    const posts = await Post.find({
      author: new Types.ObjectId(authorId),
      status: isOwnProfile ? { $in: ["active", "processing"] } : "active",
    })
      .sort({ createdAt: -1, _id: -1 })
      .populate<{ author: PopulatedAuthor | null }>(authorPopulation);
    return addLikeState(posts.map(toPostEntry), viewerId);
  },

  async searchPosts(
    query: string,
    viewerId: string,
    limit = 5
  ): Promise<PostEntry[]> {
    const matcher = new RegExp(escapeRegex(query), "i");
    const posts = await Post.find({
      status: "active",
      $or: [
        { title: matcher },
        { caption: matcher },
        { hashtags: matcher },
      ],
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .populate<{ author: PopulatedAuthor | null }>(authorPopulation);

    return addLikeState(posts.map(toPostEntry), viewerId);
  },

  async getPost(postId: string, viewerId: string): Promise<PostEntry> {
    if (!/^[a-f\d]{24}$/i.test(postId)) {
      throw new AppError(400, "Invalid post ID");
    }
    const post = await Post.findOne({
      _id: new Types.ObjectId(postId),
      $or: [
        { status: "active" },
        { author: new Types.ObjectId(viewerId), status: "processing" },
      ],
    }).populate<{ author: PopulatedAuthor | null }>(authorPopulation);
    if (!post) throw new AppError(404, "Post not found");
    const [entry] = await addLikeState([toPostEntry(post)], viewerId);
    return entry;
  },

  async getHeat(authorId: string): Promise<number> {
    const result = await Post.aggregate<{ heat: number }>([
      {
        $match: {
          author: new Types.ObjectId(authorId),
          status: "active",
        },
      },
      {
        $lookup: {
          from: PostLike.collection.name,
          localField: "_id",
          foreignField: "post",
          as: "likes",
        },
      },
      {
        $group: {
          _id: null,
          heat: {
            $sum: {
              $add: [
                { $ifNull: ["$engagementCredits", 0] },
                { $size: "$likes" },
              ],
            },
          },
        },
      },
    ]);
    return result[0]?.heat || 0;
  },
};
