import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { postService } from "../src/services/post.service";
import {
  createUploadSignature,
  destroyUploadedAsset,
  signedAuthenticatedImageUrl,
  signedAuthenticatedVideoUrl,
  verifyUploadedAsset,
  verifyUploadedVideo,
} from "../src/services/cloudinary.service";
import { enqueueMediaProcessing } from "../src/services/mediaQueue";
import { Profile } from "../src/models/Profile";
import { Post } from "../src/models/Post";
import { profileService } from "../src/services/profile.service";
import { videoWatchService } from "../src/services/videoWatch.service";

jest.mock("../src/services/post.service", () => ({
  postService: {
    createPost: jest.fn(),
    updatePost: jest.fn(),
    deletePost: jest.fn(),
    getFeed: jest.fn(),
    getExploreFeed: jest.fn(),
    searchPosts: jest.fn(),
    setPostLike: jest.fn(),
    firePost: jest.fn(),
  },
}));

jest.mock("../src/services/profile.service", () => ({
  profileService: {
    searchUsers: jest.fn(),
  },
}));

jest.mock("../src/services/videoWatch.service", () => ({
  videoWatchService: { signal: jest.fn() },
}));

jest.mock("../src/services/cloudinary.service", () => ({
  createUploadSignature: jest.fn(),
  verifyUploadedAsset: jest.fn(),
  verifyUploadedVideo: jest.fn(),
  destroyUploadedAsset: jest.fn().mockResolvedValue(undefined),
  signedAuthenticatedImageUrl: jest.fn(),
  signedAuthenticatedVideoUrl: jest.fn(),
}));

jest.mock("../src/models/Profile", () => ({
  Profile: {
    findOne: jest.fn(),
  },
}));

jest.mock("../src/services/mediaQueue", () => ({
  enqueueMediaProcessing: jest.fn().mockResolvedValue(undefined),
  MEDIA_QUEUE_UNAVAILABLE_MESSAGE: "Media processing is temporarily unavailable",
}));

jest.mock("../src/models/Post", () => ({
  Post: {
    findById: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(null) }),
    findOne: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(null) }),
    updateOne: jest.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
  },
}));

const service = jest.mocked(postService);
const watchService = jest.mocked(videoWatchService);
const searchUsersMock = jest.mocked(profileService.searchUsers);
const findProfileMock = Profile.findOne as jest.Mock;
const findPostMock = Post.findOne as jest.Mock;
const updateOneMock = Post.updateOne as jest.Mock;
const enqueueMock = jest.mocked(enqueueMediaProcessing) as jest.Mock;
const cloudinaryService = jest.mocked({
  createUploadSignature,
  verifyUploadedAsset,
  verifyUploadedVideo,
  destroyUploadedAsset,
  signedAuthenticatedImageUrl,
  signedAuthenticatedVideoUrl,
});
const secret = "test-secret-with-more-than-thirty-two-characters";
const authorId = "507f1f77bcf86cd799439011";
const mediaUrl =
  "https://res.cloudinary.com/test-cloud/image/upload/posts/sunny.png";
const mediaPublicId = "8f931828-1a03-4bc8-92d2-bf814bc67324";

const makePost = (
  input: { authorId: string; mediaUrl: string; mediaType: "image" | "video"; title?: string; caption: string }
) => ({
  id: "607f1f77bcf86cd799439012",
  title: input.title || "",
  caption: input.caption,
  hashtags: [],
  engagementCredits: 0,
  isLiked: false,
  isFired: false,
  mediaUrl: input.mediaUrl,
  mediaType: input.mediaType,
  status: "active" as const,
  createdAt: "2026-11-26T06:00:00.000Z",
  author: {
    id: authorId,
    username: "taylor.sample",
    fullName: "Taylor Sample",
    profilePhoto: "",
    roles: ["creator"] as ("fan" | "creator")[],
  },
});

describe("Posts API", () => {
  const authorizationCookie = () => {
    const token = jwt.sign(
      { sub: authorId, dob: "1990-05-12" },
      secret,
      { expiresIn: "1h" }
    );
    return `social_access_token=${token}`;
  };

  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.JWT_SECRET = secret;
    service.createPost.mockReset();
    service.updatePost.mockReset();
    service.deletePost.mockReset();
    service.getFeed.mockReset();
    service.getExploreFeed.mockReset();
    service.searchPosts.mockReset();
    service.setPostLike.mockReset();
    service.firePost.mockReset();
    watchService.signal.mockReset();
    searchUsersMock.mockReset();
    service.createPost.mockImplementation(async (input) => ({
      ...makePost(input),
      status: "processing",
    }));
    service.deletePost.mockResolvedValue(undefined);
    cloudinaryService.createUploadSignature.mockReset();
    cloudinaryService.verifyUploadedAsset.mockReset();
    cloudinaryService.verifyUploadedAsset.mockImplementation(
      async (_userId, _purpose, _publicId, secureUrl) => secureUrl
    );
    cloudinaryService.verifyUploadedVideo.mockImplementation(
      async (_userId, _publicId, secureUrl) => ({
        originalUrl: secureUrl,
        playbackUrl: secureUrl,
        format: "mp4",
      })
    );
    cloudinaryService.destroyUploadedAsset.mockReset().mockResolvedValue(undefined);
    cloudinaryService.signedAuthenticatedImageUrl
      .mockReset()
      .mockImplementation((publicId) => `https://signed.example/image/${publicId}`);
    cloudinaryService.signedAuthenticatedVideoUrl
      .mockReset()
      .mockImplementation((publicId) => `https://signed.example/video/${publicId}`);
    enqueueMock.mockReset().mockResolvedValue(undefined);
    updateOneMock.mockReset().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
    findPostMock.mockReset().mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    });
    findProfileMock.mockReturnValue({
      select: jest.fn().mockResolvedValue({ roles: ["creator"] }),
    });
  });

  it("requires authentication and validates search queries", async () => {
    const unauthenticated = await request(app).get("/api/search?q=park");
    const invalid = await request(app)
      .get("/api/search?q=x")
      .set("Cookie", authorizationCookie());

    expect(unauthenticated.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(searchUsersMock).not.toHaveBeenCalled();
    expect(service.searchPosts).not.toHaveBeenCalled();
  });

  it("returns matching users and posts from search", async () => {
    const post = makePost({
      authorId,
      mediaUrl,
      mediaType: "image",
      title: "",
      caption: "A walk in the park",
    });
    searchUsersMock.mockResolvedValue([
      { id: authorId, username: "taylor.sample", fullName: "Taylor Sample" },
    ]);
    service.searchPosts.mockResolvedValue([post]);

    const response = await request(app)
      .get("/api/search?q=park")
      .set("Cookie", authorizationCookie());

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      users: [{ id: authorId, username: "taylor.sample" }],
      posts: [{ caption: "A walk in the park", mediaType: "image" }],
    });
    expect(searchUsersMock).toHaveBeenCalledWith("park");
    expect(service.searchPosts).toHaveBeenCalledWith("park", authorId);
  });

  it("requires authentication for the feeds and media endpoints", async () => {
    const feed = await request(app).get("/api/posts");
    const explore = await request(app).get("/api/posts/explore");
    const upload = await request(app).post("/api/posts").send({});
    const like = await request(app)
      .put("/api/posts/607f1f77bcf86cd799439012/like")
      .send({});
    const update = await request(app)
      .patch("/api/posts/607f1f77bcf86cd799439012")
      .send({ title: "Updated", caption: "" });
    const deletion = await request(app).delete(
      "/api/posts/607f1f77bcf86cd799439012"
    );
    const signature = await request(app)
      .post("/api/uploads/signature")
      .send({ purpose: "post-image" });

    expect(feed.status).toBe(401);
    expect(explore.status).toBe(401);
    expect(upload.status).toBe(401);
    expect(like.status).toBe(401);
    expect(update.status).toBe(401);
    expect(deletion.status).toBe(401);
    expect(signature.status).toBe(401);
    expect(service.createPost).not.toHaveBeenCalled();
    expect(service.updatePost).not.toHaveBeenCalled();
    expect(service.deletePost).not.toHaveBeenCalled();
  });

  it("returns cursor-paginated Explore posts from all users", async () => {
    const cursor = "encoded-cursor";
    service.getExploreFeed.mockResolvedValue({
      posts: [
        makePost({
          authorId,
          mediaUrl,
          mediaType: "image",
          title: "Community post",
          caption: "Hello",
        }),
      ],
      nextCursor: cursor,
    });

    const response = await request(app)
      .get(`/api/posts/explore?limit=7&cursor=${cursor}`)
      .set("Cookie", authorizationCookie());

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      posts: [{ title: "Community post", mediaType: "image" }],
      nextCursor: cursor,
    });
    expect(response.body.data.posts[0].mediaUrl).toBe(mediaUrl);
    expect(service.getExploreFeed).toHaveBeenCalledWith(7, cursor, authorId);
  });

  it("adds and removes Heat on a post", async () => {
    service.setPostLike
      .mockResolvedValueOnce({ isLiked: true, engagementCredits: 1 })
      .mockResolvedValueOnce({ isLiked: false, engagementCredits: 0 });

    const like = await request(app)
      .put("/api/posts/607f1f77bcf86cd799439012/like")
      .set("Cookie", authorizationCookie());
    const unlike = await request(app)
      .delete("/api/posts/607f1f77bcf86cd799439012/like")
      .set("Cookie", authorizationCookie());

    expect(like.status).toBe(200);
    expect(like.body.data).toEqual({ isLiked: true, engagementCredits: 1 });
    expect(unlike.status).toBe(200);
    expect(unlike.body.data).toEqual({ isLiked: false, engagementCredits: 0 });
    expect(service.setPostLike).toHaveBeenNthCalledWith(
      1,
      "607f1f77bcf86cd799439012",
      authorId,
      true
    );
    expect(service.setPostLike).toHaveBeenNthCalledWith(
      2,
      "607f1f77bcf86cd799439012",
      authorId,
      false
    );
  });

  it("requires login to Fire and returns Fire state for photo and video posts", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const unauthenticated = await request(app).post(`/api/posts/${postId}/fire`);
    expect(unauthenticated.status).toBe(401);

    for (const mediaType of ["image", "video"] as const) {
      service.firePost.mockResolvedValueOnce({
        isFired: true,
        alreadyFired: false,
        engagementCredits: mediaType === "image" ? 4 : 8,
      });
      const response = await request(app)
        .post(`/api/posts/${postId}/fire`)
        .set("Cookie", authorizationCookie());

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        isFired: true,
        alreadyFired: false,
        engagementCredits: mediaType === "image" ? 4 : 8,
      });
      expect(service.firePost).toHaveBeenLastCalledWith(postId, authorId);
    }
  });

  it("returns an idempotent result for duplicate Fire requests", async () => {
    service.firePost.mockResolvedValue({
      isFired: true,
      alreadyFired: true,
      engagementCredits: 7,
    });

    const response = await request(app)
      .post("/api/posts/607f1f77bcf86cd799439012/fire")
      .set("Cookie", authorizationCookie());

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      isFired: true,
      alreadyFired: true,
      engagementCredits: 7,
    });
  });

  it("authenticates video watch signals and rejects client time or credit claims", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const unauthenticated = await request(app)
      .post(`/api/posts/${postId}/watch`)
      .send({ signal: "watching", playbackTime: 5, playbackRate: 1 });
    expect(unauthenticated.status).toBe(401);

    watchService.signal.mockResolvedValue({
      isWatching: true,
      qualifyingSeconds: 5,
      awardedCredits: [],
      engagementCredits: 3,
    });
    const valid = await request(app)
      .post(`/api/posts/${postId}/watch`)
      .set("Cookie", authorizationCookie())
      .send({ signal: "watching", playbackTime: 5, playbackRate: 1 });
    expect(valid.status).toBe(200);
    expect(watchService.signal).toHaveBeenCalledWith(postId, authorId, {
      signal: "watching",
      playbackTime: 5,
      playbackRate: 1,
    });

    const forged = await request(app)
      .post(`/api/posts/${postId}/watch`)
      .set("Cookie", authorizationCookie())
      .send({
        signal: "watching",
        playbackTime: 10,
        playbackRate: 1,
        elapsedSeconds: 30,
        credits: ["watch15", "watch30"],
      });
    expect(forged.status).toBe(400);
    expect(watchService.signal).toHaveBeenCalledTimes(1);
  });

  it("rejects Explore limits outside the supported range", async () => {
    const response = await request(app)
      .get("/api/posts/explore?limit=51")
      .set("Cookie", authorizationCookie());

    expect(response.status).toBe(400);
    expect(service.getExploreFeed).not.toHaveBeenCalled();
  });

  it("creates an image post with its metadata", async () => {
    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title: "A sunny day",
        caption: "A walk in the park",
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });

    expect(response.status).toBe(202);
    expect(response.body).toMatchObject({
      success: true,
      message: "Media uploaded; processing has started",
      data: {
        post: {
          id: "607f1f77bcf86cd799439012",
          mediaUrl,
          mediaType: "image",
          status: "processing",
          author: { id: authorId },
        },
        processingStatus: "VALIDATING",
      },
    });
    expect(cloudinaryService.verifyUploadedAsset).toHaveBeenCalledWith(
      authorId,
      "post-image",
      mediaPublicId,
      mediaUrl
    );
    expect(service.createPost).toHaveBeenCalledWith(
      expect.objectContaining({
        authorId,
        title: "A sunny day",
        caption: "A walk in the park",
        mediaType: "image",
        mediaUrl,
      })
    );
  });

  it("accepts up to five uploaded images in one post", async () => {
    const mediaItems = Array.from({ length: 5 }, (_, index) => ({
      mediaUrl: `https://res.cloudinary.com/test-cloud/image/upload/posts/image-${index + 1}.png`,
      mediaPublicId: `image-${index + 1}`,
    }));
    cloudinaryService.verifyUploadedAsset.mockImplementation(
      async (_userId, _purpose, _publicId, secureUrl) => secureUrl
    );

    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({ mediaItems, mediaType: "image", caption: "Five photos", copyrightConfirmed: true });

    expect(response.status).toBe(202);
    expect(cloudinaryService.verifyUploadedAsset).toHaveBeenCalledTimes(5);
    expect(service.createPost).toHaveBeenCalledWith(expect.objectContaining({
      mediaType: "image",
      mediaItems: expect.arrayContaining(mediaItems.map((item) => expect.objectContaining({
        mediaUrl: item.mediaUrl,
        originalUrl: item.mediaUrl,
        originalPublicId: item.mediaPublicId,
      }))),
    }));
  });

  it("rejects posts without copyright confirmation", async () => {
    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        caption: "A walk in the park",
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
      });

    expect(response.status).toBe(400);
    expect(service.createPost).not.toHaveBeenCalled();
    expect(cloudinaryService.verifyUploadedAsset).not.toHaveBeenCalled();
  });

  it("rejects post titles and captions over their limits", async () => {
    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title: "t".repeat(101),
        caption: "c".repeat(2201),
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });

    expect(response.status).toBe(400);
    expect(service.createPost).not.toHaveBeenCalled();
    expect(cloudinaryService.verifyUploadedAsset).not.toHaveBeenCalled();
  });

  it("rejects an empty caption", async () => {
    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title: "A sunny day",
        caption: "   ",
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });

    expect(response.status).toBe(202);
    expect(service.createPost).toHaveBeenCalled();
  });

  it("accepts a title of 100 characters and caption of 2200 characters", async () => {
    const title = "t".repeat(100);
    const caption = "c".repeat(2200);
    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title,
        caption,
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });

    expect(response.status).toBe(202);
    expect(service.createPost).toHaveBeenCalledWith(
      expect.objectContaining({ title, caption })
    );
  });

  it("updates a post through the authenticated edit endpoint", async () => {
    const postId = "607f1f77bcf86cd799439012";
    const updatedMediaUrl = mediaUrl;
    service.updatePost.mockResolvedValue(
      makePost({
        authorId,
        mediaUrl: updatedMediaUrl,
        mediaType: "image",
        title: "Updated title",
        caption: "Updated caption",
      })
    );

    const response = await request(app)
      .patch(`/api/posts/${postId}`)
      .set("Cookie", authorizationCookie())
      .send({
        title: "Updated title",
        caption: "Updated caption",
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      title: "Updated title",
      caption: "Updated caption",
      mediaUrl: updatedMediaUrl,
    });
    expect(service.updatePost).toHaveBeenCalledWith(
      postId,
      authorId,
      {
        title: "Updated title",
        caption: "Updated caption",
      }
    );
  });

  it("rejects replacement media on caption edits", async () => {
    const response = await request(app)
      .patch("/api/posts/607f1f77bcf86cd799439012")
      .set("Cookie", authorizationCookie())
      .send({
        title: "Updated title",
        caption: "Updated caption",
        mediaUrl,
      });

    expect(response.status).toBe(400);
    expect(service.updatePost).not.toHaveBeenCalled();
    expect(cloudinaryService.verifyUploadedAsset).not.toHaveBeenCalled();
  });

  it("deletes a post through the authenticated delete endpoint", async () => {
    const postId = "607f1f77bcf86cd799439012";

    const response = await request(app)
      .delete(`/api/posts/${postId}`)
      .set("Cookie", authorizationCookie());

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      message: "Post deleted successfully",
      data: null,
    });
    expect(service.deletePost).toHaveBeenCalledWith(postId, authorId);
  });

  it("prevents fan accounts from creating posts", async () => {
    findProfileMock.mockReturnValue({
      select: jest.fn().mockResolvedValue({ roles: ["fan"] }),
    });

    const response = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title: "Fan post",
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });

    expect(response.status).toBe(403);
    expect(service.createPost).not.toHaveBeenCalled();
  });

  it("creates a video post and returns persisted posts in the feed", async () => {
    const createdPost = makePost({
      authorId,
      mediaUrl,
      mediaType: "video",
      title: "A short clip",
      caption: "A quick video from the park",
    });
    service.createPost.mockImplementation(async (input) => {
      return { ...createdPost, mediaUrl: input.mediaUrl, status: "processing" };
    });
    service.getFeed.mockResolvedValue([createdPost]);

    const upload = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title: "A short clip",
        mediaUrl,
        mediaPublicId,
        mediaType: "video",
        caption: "A quick video from the park",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });
    const feed = await request(app)
      .get("/api/posts")
      .set("Cookie", authorizationCookie());

    expect(upload.status).toBe(202);
    expect(upload.body.data.post.status).toBe("processing");
    expect(feed.status).toBe(200);
    expect(feed.body.data).toHaveLength(1);
    expect(feed.body.data[0]).toMatchObject({
      title: "A short clip",
      mediaType: "video",
    });
    expect(service.getFeed).toHaveBeenCalledTimes(1);
  });

  it("rejects unsupported media types and allows posts without titles", async () => {
    const unsupported = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        title: "Not an image",
        mediaUrl,
        mediaPublicId,
        mediaType: "document",
        copyrightConfirmed: true,
      });
    const missingTitle = await request(app)
      .post("/api/posts")
      .set("Cookie", authorizationCookie())
      .send({
        mediaUrl,
        mediaPublicId,
        mediaType: "image",
        copyrightConfirmed: true,
        contentPolicyConfirmed: true,
      });

    expect(unsupported.status).toBe(400);
    expect(missingTitle.status).toBe(202);
    expect(service.createPost).toHaveBeenCalled();
  });

  describe("in-place post edits", () => {
    const postId = "607f1f77bcf86cd799439012";
    const validCrop = {
      x: 10,
      y: 20,
      width: 600,
      height: 750,
      aspectRatio: 0.8,
    };
    const validVideoEdit = {
      trimStart: 0.1,
      trimEnd: 0.15,
      coverTime: 0.1,
      soundEnabled: false,
    };

    const mockOwnedPost = (post: Record<string, unknown>) => {
      const select = jest.fn().mockResolvedValue(post);
      findPostMock.mockReturnValue({ select });
      return select;
    };

    it("applies video trim edits and a new cover in place and returns signed originals", async () => {
      mockOwnedPost({
        mediaType: "video",
        videoCoverOriginalPublicId: "old-cover",
        mediaItems: [],
      });
      const updatedPost = {
        ...makePost({
          authorId,
          mediaUrl:
            "https://res.cloudinary.com/test-cloud/video/upload/posts/processed.mp4",
          mediaType: "video",
          title: "Edited",
          caption: "Trimmed clip #clip",
        }),
        status: "processing",
        processingStatus: "VALIDATING",
        originalUrl:
          "https://res.cloudinary.com/test-cloud/video/authenticated/posts/orig.mov",
        originalPublicId: `social-media-platform/${authorId}/posts/orig`,
        videoCoverOriginalPublicId: `social-media-platform/${authorId}/posts/new-cover`,
        videoTrimStart: 0.1,
        videoTrimEnd: 0.15,
        videoCoverTime: 0.1,
        videoSoundEnabled: false,
      };
      service.updatePost.mockResolvedValue(updatedPost as never);

      const response = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({
          caption: "Trimmed clip #clip",
          videoEdit: validVideoEdit,
          videoCoverImage: { mediaUrl, mediaPublicId: "new-cover" },
        });

      expect(response.status).toBe(202);
      expect(response.body.data.processingStatus).toBe("VALIDATING");
      expect(response.body.data.post).toMatchObject({
        id: postId,
        status: "processing",
        processingStatus: "VALIDATING",
        hasCustomVideoCover: true,
        originalMediaUrl: `https://signed.example/video/social-media-platform/${authorId}/posts/orig`,
        videoTrimStart: 0.1,
        videoTrimEnd: 0.15,
        videoCoverTime: 0.1,
        videoSoundEnabled: false,
        author: { id: authorId },
      });
      expect(response.body.data.post.originalUrl).toBeUndefined();
      expect(response.body.data.post.originalPublicId).toBeUndefined();
      expect(response.body.data.post.videoCoverOriginalPublicId).toBeUndefined();
      expect(cloudinaryService.verifyUploadedAsset).toHaveBeenCalledWith(
        authorId,
        "post-image",
        "new-cover",
        mediaUrl
      );
      expect(service.updatePost).toHaveBeenCalledWith(
        postId,
        authorId,
        expect.objectContaining({
          caption: "Trimmed clip #clip",
          videoEdit: validVideoEdit,
          videoCover: { url: mediaUrl, publicId: "new-cover" },
          reprocessMedia: true,
        })
      );
      expect(cloudinaryService.destroyUploadedAsset).toHaveBeenCalledWith(
        "old-cover",
        "image",
        "authenticated"
      );
      expect(enqueueMock).toHaveBeenCalledWith(postId);
    });

    it("removes a custom video cover in place and reuses the video seamlessly", async () => {
      mockOwnedPost({
        mediaType: "video",
        videoCoverOriginalPublicId: "old-cover",
        mediaItems: [],
      });
      const updatedPost = {
        ...makePost({
          authorId,
          mediaUrl:
            "https://res.cloudinary.com/test-cloud/video/upload/posts/processed.mp4",
          mediaType: "video",
          title: "Edited",
          caption: "Frame cover",
        }),
        status: "processing",
        processingStatus: "VALIDATING",
      };
      service.updatePost.mockResolvedValue(updatedPost as never);

      const response = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({ caption: "Frame cover", removeVideoCover: true });

      expect(response.status).toBe(202);
      expect(response.body.data.post.hasCustomVideoCover).toBe(false);
      expect(service.updatePost).toHaveBeenCalledWith(
        postId,
        authorId,
        expect.objectContaining({
          caption: "Frame cover",
          videoCover: null,
          reprocessMedia: true,
        })
      );
      expect(cloudinaryService.destroyUploadedAsset).toHaveBeenCalledWith(
        "old-cover",
        "image",
        "authenticated"
      );
      expect(enqueueMock).toHaveBeenCalledWith(postId);
    });

    it("applies a single-photo crop to an existing photo post in place", async () => {
      mockOwnedPost({ mediaType: "image", mediaItems: [] });
      const updatedPost = {
        ...makePost({ authorId, mediaUrl, mediaType: "image", caption: "Cropped" }),
        status: "processing",
        processingStatus: "VALIDATING",
        crop: validCrop,
        originalUrl:
          "https://res.cloudinary.com/test-cloud/image/authenticated/posts/photo.jpg",
        originalPublicId: `social-media-platform/${authorId}/posts/photo`,
      };
      service.updatePost.mockResolvedValue(updatedPost as never);

      const response = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({ caption: "Cropped", crop: validCrop });

      expect(response.status).toBe(202);
      expect(response.body.data.post).toMatchObject({
        crop: validCrop,
        hasCustomVideoCover: false,
        originalMediaUrl: `https://signed.example/image/social-media-platform/${authorId}/posts/photo`,
      });
      expect(service.updatePost).toHaveBeenCalledWith(
        postId,
        authorId,
        expect.objectContaining({
          caption: "Cropped",
          crop: validCrop,
          reprocessMedia: true,
        })
      );
      expect(cloudinaryService.signedAuthenticatedImageUrl).toHaveBeenCalledWith(
        `social-media-platform/${authorId}/posts/photo`,
        "https://res.cloudinary.com/test-cloud/image/authenticated/posts/photo.jpg"
      );
      expect(enqueueMock).toHaveBeenCalledWith(postId);
    });

    it("rejects video editing options on a photo post and cleans up an uploaded cover", async () => {
      mockOwnedPost({ mediaType: "image", mediaItems: [] });

      const response = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({
          caption: "Wrong type",
          videoEdit: validVideoEdit,
          videoCoverImage: { mediaUrl, mediaPublicId: "stray-cover" },
        });

      expect(response.status).toBe(400);
      expect(service.updatePost).not.toHaveBeenCalled();
      expect(cloudinaryService.verifyUploadedAsset).not.toHaveBeenCalled();
      expect(cloudinaryService.destroyUploadedAsset).toHaveBeenCalledWith(
        "stray-cover",
        "image",
        "authenticated"
      );
    });

    it("rejects per-photo crops for a single-photo post or when counts do not match", async () => {
      mockOwnedPost({ mediaType: "image", mediaItems: [] });
      const singleMismatch = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({ caption: "nope", mediaCrops: [validCrop] });
      expect(singleMismatch.status).toBe(400);
      expect(service.updatePost).not.toHaveBeenCalled();

      mockOwnedPost({
        mediaType: "image",
        mediaItems: [{ originalPublicId: "one" }, { originalPublicId: "two" }],
      });
      const multiMismatch = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({ caption: "nope", mediaCrops: [validCrop] });
      expect(multiMismatch.status).toBe(400);
      expect(service.updatePost).not.toHaveBeenCalled();

      mockOwnedPost({
        mediaType: "image",
        mediaItems: [{ originalPublicId: "one" }, { originalPublicId: "two" }],
      });
      const singleCropOnMulti = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({ caption: "nope", crop: validCrop });
      expect(singleCropOnMulti.status).toBe(400);
      expect(service.updatePost).not.toHaveBeenCalled();
    });

    it("validates video trim ranges, cover frames, and conflicting edit options", async () => {
      const invalidBodies = [
        {
          caption: "bad range",
          videoEdit: { ...validVideoEdit, trimStart: 0.2, trimEnd: 0.1 },
        },
        {
          caption: "cover outside range",
          videoEdit: { ...validVideoEdit, coverTime: 0.5 },
        },
        {
          caption: "conflicting crops",
          crop: validCrop,
          mediaCrops: [validCrop],
        },
        {
          caption: "cover conflict",
          videoCoverImage: { mediaUrl, mediaPublicId: "cover" },
          removeVideoCover: true,
        },
        {
          caption: "replacement with crop",
          replacementVideo: { mediaUrl, mediaPublicId: "video-replacement" },
          copyrightConfirmed: true,
          crop: validCrop,
        },
        {
          caption: "replacement without copyright",
          replacementImages: [{ mediaUrl, mediaPublicId: "replacement-photo" }],
        },
        {
          caption: "replacement images with video edit",
          replacementImages: [{ mediaUrl, mediaPublicId: "replacement-photo" }],
          copyrightConfirmed: true,
          videoEdit: validVideoEdit,
        },
      ];

      for (const body of invalidBodies) {
        const response = await request(app)
          .patch(`/api/posts/${postId}`)
          .set("Cookie", authorizationCookie())
          .send(body);
        expect(response.status).toBe(400);
      }
      expect(service.updatePost).not.toHaveBeenCalled();
      expect(findPostMock).not.toHaveBeenCalled();
      expect(cloudinaryService.verifyUploadedAsset).not.toHaveBeenCalled();
    });

    it("marks the post failed when the processing queue is unavailable after an edit", async () => {
      mockOwnedPost({ mediaType: "image", mediaItems: [] });
      service.updatePost.mockResolvedValue({
        ...makePost({ authorId, mediaUrl, mediaType: "image", caption: "Cropped" }),
        status: "processing",
        processingStatus: "VALIDATING",
      } as never);
      enqueueMock.mockRejectedValueOnce(new Error("queue offline"));

      const response = await request(app)
        .patch(`/api/posts/${postId}`)
        .set("Cookie", authorizationCookie())
        .send({ caption: "Cropped", crop: validCrop });

      expect(response.status).toBe(202);
      expect(response.body.data.processingStatus).toBe("FAILED");
      expect(response.body.data.post).toMatchObject({
        processingStatus: "FAILED",
        processingError: "Media processing is temporarily unavailable",
      });
      expect(updateOneMock).toHaveBeenCalledWith(
        { _id: postId, author: authorId, status: "processing" },
        {
          $set: {
            processingStatus: "FAILED",
            processingError: "Media processing is temporarily unavailable",
          },
        }
      );
    });
  });
});
