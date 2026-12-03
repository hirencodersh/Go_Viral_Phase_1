import { Types } from "mongoose";
import { Post } from "../src/models/Post";
import { postService } from "../src/services/post.service";

jest.mock("../src/models/Post", () => ({
  Post: {
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
  },
}));

const findPosts = jest.mocked(Post.find);
const findOneAndUpdate = jest.mocked(Post.findOneAndUpdate);
const findOneAndDelete = jest.mocked(Post.findOneAndDelete);
const authorId = "507f1f77bcf86cd799439011";

const makeRecord = (id: string, createdAt: string) => ({
  _id: new Types.ObjectId(id),
  author: {
    _id: new Types.ObjectId(authorId),
    profile: {
      username: "taylor.sample",
      fullName: "Taylor Sample",
      profilePhoto: "",
    },
  },
  title: "Test post",
  caption: "",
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
    findOneAndUpdate.mockReset();
    findOneAndDelete.mockReset();
  });

  it("uses a stable newest-first cursor and returns another page when available", async () => {
    const records = [
      makeRecord("607f1f77bcf86cd799439011", "2026-11-27T06:00:00.000Z"),
      makeRecord("607f1f77bcf86cd799439012", "2026-11-26T06:00:00.000Z"),
      makeRecord("607f1f77bcf86cd799439013", "2026-11-25T06:00:00.000Z"),
    ];
    const query = mockFindResult(records);

    const page = await postService.getExploreFeed(2);

    expect(findPosts).toHaveBeenCalledWith({});
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.limit).toHaveBeenCalledWith(3);
    expect(page.posts.map((post) => post.id)).toEqual([
      "607f1f77bcf86cd799439011",
      "607f1f77bcf86cd799439012",
    ]);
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

    const page = await postService.getExploreFeed(20, cursor);

    expect(findPosts).toHaveBeenCalledWith({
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
    await expect(postService.getExploreFeed(20, "invalid-cursor")).rejects
      .toMatchObject({ statusCode: 400, message: "Invalid post feed cursor" });

    expect(findPosts).not.toHaveBeenCalled();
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
      },
      { $set: { title: "Updated title", caption: "Updated caption" } },
      { new: true, runValidators: true }
    );
    expect(post).toMatchObject({
      id: postId,
      title: "Updated title",
      caption: "Updated caption",
    });
  });

  it("deletes only a post owned by the requesting author", async () => {
    const postId = "607f1f77bcf86cd799439012";
    findOneAndDelete.mockResolvedValue({} as never);

    await expect(postService.deletePost(postId, authorId)).resolves.toBeUndefined();

    expect(findOneAndDelete).toHaveBeenCalledWith({
      _id: new Types.ObjectId(postId),
      author: new Types.ObjectId(authorId),
    });
  });

  it("rejects malformed post IDs before querying MongoDB", async () => {
    await expect(postService.deletePost("invalid", authorId)).rejects
      .toMatchObject({ statusCode: 400, message: "Invalid post ID" });

    expect(findOneAndDelete).not.toHaveBeenCalled();
  });

  it("returns not found when a post is not owned by the requester", async () => {
    findOneAndDelete.mockResolvedValue(null);

    await expect(
      postService.deletePost("607f1f77bcf86cd799439012", authorId)
    ).rejects.toMatchObject({ statusCode: 404, message: "Post not found" });
  });
});
