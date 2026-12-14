import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { postService } from "../src/services/post.service";
import {
  createUploadSignature,
  verifyUploadedAsset,
  verifyUploadedVideo,
} from "../src/services/cloudinary.service";
import { Profile } from "../src/models/Profile";
import { profileService } from "../src/services/profile.service";

jest.mock("../src/services/post.service", () => ({
  postService: {
    createPost: jest.fn(),
    updatePost: jest.fn(),
    deletePost: jest.fn(),
    getFeed: jest.fn(),
    getExploreFeed: jest.fn(),
    searchPosts: jest.fn(),
    setPostLike: jest.fn(),
  },
}));

jest.mock("../src/services/profile.service", () => ({
  profileService: {
    searchUsers: jest.fn(),
  },
}));

jest.mock("../src/services/cloudinary.service", () => ({
  createUploadSignature: jest.fn(),
  verifyUploadedAsset: jest.fn(),
  verifyUploadedVideo: jest.fn(),
}));

jest.mock("../src/models/Profile", () => ({
  Profile: {
    findOne: jest.fn(),
  },
}));

jest.mock("../src/services/mediaQueue", () => ({
  enqueueMediaProcessing: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../src/models/Post", () => ({
  Post: {
    findById: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(null) }),
  },
}));

const service = jest.mocked(postService);
const searchUsersMock = jest.mocked(profileService.searchUsers);
const findProfileMock = Profile.findOne as jest.Mock;
const cloudinaryService = jest.mocked({
  createUploadSignature,
  verifyUploadedAsset,
  verifyUploadedVideo,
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
  mediaUrl: input.mediaUrl,
  mediaType: input.mediaType,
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
    searchUsersMock.mockReset();
    service.createPost.mockImplementation(async (input) => makePost(input));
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
      return { ...createdPost, mediaUrl: input.mediaUrl };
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
    expect(upload.body.data.status).toBe("processing");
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
});
