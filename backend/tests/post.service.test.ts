import { Types } from "mongoose";
import { EngagementCredit } from "../src/models/EngagementCredit";
import { Post } from "../src/models/Post";
import { PostLike } from "../src/models/PostLike";
import { extractHashtags, postService } from "../src/services/post.service";

jest.mock("../src/models/Post", () => ({
  Post: {
    find: jest.fn(),
    findById: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(),
  },
}));

jest.mock("../src/models/PostLike", () => ({
  PostLike: {
    aggregate: jest.fn(),
    find: jest.fn(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
    countDocuments: jest.fn(),
  },
}));

jest.mock("../src/models/EngagementCredit", () => ({
  EngagementCredit: {
    find: jest.fn(),
  },
}));

const findPosts = jest.mocked(Post.find);
const findPost = jest.mocked(Post.findOne);
const findOneAndUpdate = jest.mocked(Post.findOneAndUpdate);
const findById = jest.mocked(Post.findById);
const updatePost = jest.mocked(Post.updateOne);
const aggregateLikes = jest.mocked(PostLike.aggregate);
const findLikes = jest.mocked(PostLike.find);
const findCredits = jest.mocked(EngagementCredit.find);
const authorId = "507f1f77bcf86cd799439011";
const viewerId = "507f1f77bcf86cd799439014";

describe("extractHashtags", () => {
  it("extracts unique hashtags without duplicates", () => {
    expect(
      extractHashtags("Enjoy #GoViral #Creator #goviral #Photography")
    ).toEqual(["GoViral", "Creator", "Photography"]);
  });
});

const makeRecord = (id: string, createdAt: string) => ({
  _id: new Types.ObjectId(id),
  author: {
    _id: new Types.ObjectId(authorId),
    profile: {
      username: "taylor.sample",
      fullName: "Taylor Sample",
      profilePhoto: "",
      roles: ["creator"],
    },
  },
  title: "Test post",
  caption: "",
  hashtags: [],
  engagementCredits: 0,
  mediaUrl: "/uploads/test.png",
  mediaType: "image" as const,
  createdAt: new Date(createdAt),
});

const mockFindResult = (records: ReturnType<typeof makeRecord>[]) => {
  const populate = jest.fn().mockResolvedValue(records);
  const limit = jest.fn().mockReturnValue({ populate });
  const sort = jest.fn().mockReturnValue({ limit });
  findPosts.mockReturnValue({ sort } as never);
  return { sort, limit };
};

describe("postService.getExploreFeed", () => {
  beforeEach(() => {
    findPosts.mockReset();
    findPost.mockReset();
    findOneAndUpdate.mockReset();
    findById.mockReset();
    updatePost.mockReset();
    aggregateLikes.mockReset().mockResolvedValue([]);
    findLikes.mockReset().mockReturnValue({
      select: jest.fn().mockResolvedValue([]),
    } as never);
    findCredits.mockReset().mockReturnValue({
      select: jest.fn().mockResolvedValue([]),
    } as never);
    jest.mocked(PostLike.updateOne).mockReset();
    jest.mocked(PostLike.deleteOne).mockReset();
    jest.mocked(PostLike.countDocuments).mockReset();
  });

  it("uses a stable newest-first cursor and returns another page when available", async () => {
    const records = [
      makeRecord("607f1f77bcf86cd799439011", "2026-11-27T06:00:00.000Z"),
      makeRecord("607f1f77bcf86cd799439012", "2026-11-26T06:00:00.000Z"),
      makeRecord("607f1f77bcf86cd799439013", "2026-11-25T06:00:00.000Z"),
    ];
    const query = mockFindResult(records);

    const page = await postService.getExploreFeed(2, undefined, viewerId);

    expect(findPosts).toHaveBeenCalledWith({ status: "active" });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.limit).toHaveBeenCalledWith(3);
    expect(page.posts.map((post) => post.id)).toEqual([
      "607f1f77bcf86cd799439011",
      "607f1f77bcf86cd799439012",
    ]);
    expect(page.posts[0]).toMatchObject({
      engagementCredits: 0,
      isLiked: false,
    });
    expect(JSON.parse(Buffer.from(page.nextCursor!, "base64url").toString())).toEqual({
      id: "607f1f77bcf86cd799439012",
      createdAt: "2026-11-26T06:00:00.000Z",
    });
  });

  it("uses the cursor as a strict continuation and returns no cursor at the end", async () => {
    const cursorId = "607f1f77bcf86cd799439012";
    const cursorDate = "2026-11-26T06:00:00.000Z";
    const cursor = Buffer.from(
      JSON.stringify({ id: cursorId, createdAt: cursorDate })
    ).toString("base64url");
    mockFindResult([]);

    const page = await postService.getExploreFeed(20, cursor, viewerId);

    expect(findPosts).toHaveBeenCalledWith({
      status: "active",
      $or: [
        { createdAt: { $lt: new Date(cursorDate) } },
        {
          createdAt: new Date(cursorDate),
          _id: { $lt: new Types.ObjectId(cursorId) },
        },
      ],
    });
    expect(page).toEqual({ posts: [], nextCursor: null });
  });

  it("rejects malformed cursors before querying MongoDB", async () => {
    await expect(
      postService.getExploreFeed(20, "invalid-cursor", viewerId)
    ).rejects
      .toMatchObject({ statusCode: 400, message: "Invalid post feed cursor" });

    expect(findPosts).not.toHaveBeenCalled();
  });

  it("includes the viewer's legacy state without adding it to credit totals", async () => {
    const postId = "607f1f77bcf86cd799439011";
    mockFindResult([makeRecord(postId, "2026-11-27T06:00:00.000Z")]);
    aggregateLikes.mockResolvedValue([
      { _id: new Types.ObjectId(postId), count: 3 },
    ] as never);
    findLikes.mockReturnValue({
      select: jest.fn().mockResolvedValue([{ post: new Types.ObjectId(postId) }]),
    } as never);

    const page = await postService.getExploreFeed(10, undefined, viewerId);

    expect(page.posts[0]).toMatchObject({
      engagementCredits: 0,
      isLiked: true,
    });
  });

  it("includes persistent Fire state in the viewer's post feed", async () => {
    const postId = "607f1f77bcf86cd799439011";
    mockFindResult([makeRecord(postId, "2026-11-27T06:00:00.000Z")]);
    findCredits.mockReturnValue({
      select: jest.fn().mockResolvedValue([{ postId: new Types.ObjectId(postId) }]),
    } as never);

    const page = await postService.getExploreFeed(10, undefined, viewerId);

    expect(page.posts[0]).toMatchObject({ isFired: true });
    expect(findCredits).toHaveBeenCalledWith({
      postId: { $in: [new Types.ObjectId(postId)] },
      userId: new Types.ObjectId(viewerId),
      type: "fire",
    });
  });

  it("returns persistent watch milestone state in the viewer's post feed", async () => {
    const postId = "607f1f77bcf86cd799439011";
    const postObjectId = new Types.ObjectId(postId);
    mockFindResult([makeRecord(postId, "2026-11-27T06:00:00.000Z")]);
    const query = (records: Array<{ postId: Types.ObjectId; type?: string }>) => ({
      select: jest.fn().mockResolvedValue(records),
    });
    findCredits
      .mockReturnValueOnce(query([{ postId: postObjectId, type: "fire" }]) as never)
      .mockReturnValueOnce(query([{ postId: postObjectId, type: "watch15" }]) as never);

    const page = await postService.getExploreFeed(10, undefined, viewerId);

    expect(page.posts[0]).toMatchObject({
      isFired: true,
      watch15Earned: true,
      watch30Earned: false,
    });
  });

  it("sets a unique like and reports the resulting Heat count", async () => {
    const postId = "607f1f77bcf86cd799439012";
    findPost.mockReturnValue({
      select: jest.fn().mockResolvedValue({ engagementCredits: 2 }),
    } as never);
    jest.mocked(PostLike.updateOne).mockResolvedValue({
      upsertedCount: 1,
    } as never);
    jest.mocked(PostLike.countDocuments).mockResolvedValue(3 as never);

    await expect(
      postService.setPostLike(postId, viewerId, true)
    ).resolves.toEqual({ isLiked: true, engagementCredits: 5 });
    expect(PostLike.updateOne).toHaveBeenCalledWith(
      {
        post: new Types.ObjectId(postId),
        user: new Types.ObjectId(viewerId),
      },
      {
        $setOnInsert: {
          post: new Types.ObjectId(postId),
          user: new Types.ObjectId(viewerId),
        },
      },
      { upsert: true }
    );
  });

  it("updates only a post owned by the requesting author", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const updatedRecord = {
      ...makeRecord(postId, "2026-11-26T06:00:00.000Z"),
      title: "Updated title",
      caption: "Updated caption",
    };
    const populate = jest.fn().mockResolvedValue(updatedRecord);
    findOneAndUpdate.mockReturnValue({ populate } as never);

    const post = await postService.updatePost(postId, authorId, {
      title: "Updated title",
      caption: "Updated caption",
    });

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      {
        $set: {
          title: "Updated title",
          caption: "Updated caption",
          hashtags: [],
        },
      },
      { new: true, runValidators: true }
    );
    expect(post).toMatchObject({
      id: postId,
      title: "Updated title",
      caption: "Updated caption",
    });
  });

  it("updates replacement images on a photo post owned by the author", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const updatedRecord = {
      ...makeRecord(postId, "2026-11-26T06:00:00.000Z"),
      mediaUrl: "https://res.cloudinary.com/test/image/authenticated/new.jpg",
      caption: "Updated photo",
      hashtags: ["nature"],
      status: "processing" as const,
    };
    const populate = jest.fn().mockResolvedValue(updatedRecord);
    findOneAndUpdate.mockReturnValue({ populate } as never);

    const post = await postService.updatePost(postId, authorId, {
      caption: "Updated photo #nature",
      replacementImages: [
        {
          mediaUrl: "https://res.cloudinary.com/test/image/authenticated/new.jpg",
          originalUrl: "https://res.cloudinary.com/test/image/authenticated/new.jpg",
          originalPublicId: `social-media-platform/${authorId}/posts/new-img`,
        },
      ],
    });

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      expect.objectContaining({
        $set: expect.objectContaining({
          caption: "Updated photo",
          hashtags: ["nature"],
          mediaUrl: "https://res.cloudinary.com/test/image/authenticated/new.jpg",
          status: "processing",
        }),
      }),
      { new: true, runValidators: true }
    );
    expect(post).toMatchObject({
      id: postId,
      caption: "Updated photo",
      hashtags: ["nature"],
    });
  });

  it("applies in-place video edits and a new cover without replacing the original", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const updatedRecord = {
      ...makeRecord(postId, "2026-11-26T06:00:00.000Z"),
      mediaType: "video" as const,
      mediaUrl: "https://res.cloudinary.com/test/video/upload/processed.mp4",
      caption: "",
      hashtags: [],
      status: "processing" as const,
      processingStatus: "VALIDATING" as const,
      videoTrimStart: 0.1,
      videoTrimEnd: 0.15,
      videoCoverTime: 0.1,
      videoSoundEnabled: false,
      videoCoverOriginalUrl: "https://res.cloudinary.com/test/image/authenticated/cover.jpg",
      videoCoverOriginalPublicId: "social-media-platform/author/posts/cover",
    };
    const populate = jest.fn().mockResolvedValue(updatedRecord);
    findOneAndUpdate.mockReturnValue({ populate } as never);

    const post = await postService.updatePost(postId, authorId, {
      caption: "",
      videoEdit: { trimStart: 0.1, trimEnd: 0.15, coverTime: 0.1, soundEnabled: false },
      videoCover: {
        url: "https://res.cloudinary.com/test/image/authenticated/cover.jpg",
        publicId: "social-media-platform/author/posts/cover",
      },
      reprocessMedia: true,
    });

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      {
        $set: {
          caption: "",
          hashtags: [],
          videoTrimStart: 0.1,
          videoTrimEnd: 0.15,
          videoCoverTime: 0.1,
          videoSoundEnabled: false,
          videoCoverOriginalUrl: "https://res.cloudinary.com/test/image/authenticated/cover.jpg",
          videoCoverOriginalPublicId: "social-media-platform/author/posts/cover",
          processingStatus: "VALIDATING",
          processingError: "",
          status: "processing",
        },
        $unset: { posterUrl: 1 },
      },
      { new: true, runValidators: true }
    );
    expect(post).toMatchObject({
      id: postId,
      videoTrimStart: 0.1,
      videoTrimEnd: 0.15,
      videoCoverTime: 0.1,
      videoSoundEnabled: false,
      status: "processing",
      processingStatus: "VALIDATING",
    });
  });

  it("clears a custom video cover and keeps trim/sound fields untouched", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const updatedRecord = {
      ...makeRecord(postId, "2026-11-26T06:00:00.000Z"),
      mediaType: "video" as const,
      status: "processing" as const,
      processingStatus: "VALIDATING" as const,
    };
    const populate = jest.fn().mockResolvedValue(updatedRecord);
    findOneAndUpdate.mockReturnValue({ populate } as never);

    await postService.updatePost(postId, authorId, {
      caption: "Removed cover",
      videoCover: null,
      reprocessMedia: true,
    });

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      {
        $set: {
          caption: "Removed cover",
          hashtags: [],
          processingStatus: "VALIDATING",
          processingError: "",
          status: "processing",
        },
        $unset: {
          videoCoverOriginalUrl: 1,
          videoCoverOriginalPublicId: 1,
          posterUrl: 1,
        },
      },
      { new: true, runValidators: true }
    );
  });

  it("applies in-place image crops and per-photo crop clears while reprocessing", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const crop = { x: 5, y: 8, width: 400, height: 500, aspectRatio: 0.8 };
    const updatedRecord = {
      ...makeRecord(postId, "2026-11-26T06:00:00.000Z"),
      crop,
      status: "processing" as const,
      processingStatus: "VALIDATING" as const,
    };
    const populate = jest.fn().mockResolvedValue(updatedRecord);
    findOneAndUpdate.mockReturnValue({ populate } as never);

    const post = await postService.updatePost(postId, authorId, {
      caption: "Recropped",
      crop,
      reprocessMedia: true,
    });

    expect(findOneAndUpdate).toHaveBeenLastCalledWith(
      {
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      {
        $set: {
          caption: "Recropped",
          hashtags: [],
          crop,
          processingStatus: "VALIDATING",
          processingError: "",
          status: "processing",
        },
      },
      { new: true, runValidators: true }
    );
    expect(post).toMatchObject({ id: postId, crop, status: "processing" });

    const multiCrop = { x: 1, y: 2, width: 300, height: 300, aspectRatio: 1 };
    await postService.updatePost(postId, authorId, {
      caption: "Multi",
      mediaCrops: [multiCrop, null],
      reprocessMedia: true,
    });

    expect(findOneAndUpdate).toHaveBeenLastCalledWith(
      {
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: { $in: ["active", "processing"] },
      },
      {
        $set: {
          caption: "Multi",
          hashtags: [],
          "mediaItems.0.crop": multiCrop,
          processingStatus: "VALIDATING",
          processingError: "",
          status: "processing",
        },
        $unset: {
          "mediaItems.1.crop": 1,
        },
      },
      { new: true, runValidators: true }
    );
  });

  it("deletes only a post owned by the requesting author", async () => {
    const postId = "607f1f77bcf86cd799439012";
    findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(postId),
        author: new Types.ObjectId(authorId),
        status: "active",
      }),
    } as never);
    updatePost.mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 } as never);

    await expect(postService.deletePost(postId, authorId)).resolves.toBeUndefined();
    expect(updatePost).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(postId), author: new Types.ObjectId(authorId), status: { $in: ["active", "processing"] } },
      { $set: { status: "deleted" } }
    );
  });

  it("rejects malformed post IDs before querying MongoDB", async () => {
    await expect(postService.deletePost("invalid", authorId)).rejects
      .toMatchObject({ statusCode: 400, message: "Invalid post ID" });

    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("omits phantom empty crop objects from hydrated multi-image media items", async () => {
    const id = "607f1f77bcf86cd799439011";
    const record = {
      ...makeRecord(id, "2026-11-27T06:00:00.000Z"),
      mediaItems: [
        {
          mediaUrl: "processed-1.webp",
          originalUrl: "original-1.jpg",
          originalPublicId: "orig-1",
          crop: { x: 1, y: 2, width: 30, height: 30, aspectRatio: 1 },
        },
        {
          mediaUrl: "processed-2.webp",
          originalUrl: "original-2.jpg",
          originalPublicId: "orig-2",
          // Hydrated Mongoose subdocuments surface an unset crop as {}.
          crop: {},
        },
      ],
    };
    mockFindResult([record as never]);

    const page = await postService.getExploreFeed(10, undefined, viewerId);

    expect(page.posts[0].mediaItems?.[0]?.crop).toEqual({
      x: 1,
      y: 2,
      width: 30,
      height: 30,
      aspectRatio: 1,
    });
    expect(page.posts[0].mediaItems?.[1]).not.toHaveProperty("crop");
  });

  it("returns not found when a post is not owned by the requester", async () => {
    findById.mockReturnValue({ select: jest.fn().mockResolvedValue(null) } as never);

    await expect(
      postService.deletePost("607f1f77bcf86cd799439012", authorId)
    ).rejects.toMatchObject({ statusCode: 404, message: "Post not found" });
  });
});
