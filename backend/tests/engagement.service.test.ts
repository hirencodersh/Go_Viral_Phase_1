import mongoose, { Types } from "mongoose";
import { EngagementCredit } from "../src/models/EngagementCredit";
import { Post } from "../src/models/Post";
import { PostLike } from "../src/models/PostLike";
import { postService } from "../src/services/post.service";

jest.mock("../src/models/EngagementCredit", () => ({
  EngagementCredit: {
    create: jest.fn(),
    exists: jest.fn(),
    find: jest.fn(),
  },
}));

jest.mock("../src/models/Post", () => ({
  Post: {
    findById: jest.fn(),
    updateOne: jest.fn(),
  },
}));

jest.mock("../src/models/PostLike", () => ({
  PostLike: { countDocuments: jest.fn() },
}));

const postId = "607f1f77bcf86cd799439012";
const userId = "507f1f77bcf86cd799439014";
const authorId = "507f1f77bcf86cd799439011";
const findById = jest.mocked(Post.findById);
const updateOne = jest.mocked(Post.updateOne);
const createCredit = jest.mocked(EngagementCredit.create);
const findCredit = jest.mocked(EngagementCredit.exists);
const countLikes = jest.mocked(PostLike.countDocuments);

const session = () => {
  const withTransaction = jest.fn(async (callback: () => Promise<void>) => callback());
  const endSession = jest.fn().mockResolvedValue(undefined);
  jest.spyOn(mongoose, "startSession").mockResolvedValue({
    withTransaction,
    endSession,
  } as never);
  return { withTransaction, endSession };
};

const postQuery = (post: unknown) => ({
  select: jest.fn().mockReturnValue({
    session: jest.fn().mockResolvedValue(post),
  }),
});

describe("postService.firePost", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    findById.mockReset();
    updateOne.mockReset().mockResolvedValue({ matchedCount: 1 } as never);
    createCredit.mockReset().mockResolvedValue([] as never);
    findCredit.mockReset();
    countLikes.mockReset().mockResolvedValue(2 as never);
  });

  it.each(["image", "video"] as const)("awards one credit for a %s post", async (mediaType) => {
    const tx = session();
    findById
      .mockReturnValueOnce(postQuery({
        author: new Types.ObjectId(authorId),
        status: "active",
        mediaType,
      }) as never)
      .mockReturnValueOnce(postQuery({ engagementCredits: 5 }) as never);

    await expect(postService.firePost(postId, userId)).resolves.toEqual({
      isFired: true,
      alreadyFired: false,
      engagementCredits: 5,
    });
    expect(countLikes).not.toHaveBeenCalled();
    expect(createCredit).toHaveBeenCalledWith(
      [{
        userId: new Types.ObjectId(userId),
        postId: new Types.ObjectId(postId),
        type: "fire",
        value: 1,
      }],
      { session: expect.anything() }
    );
    expect(updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(postId), status: "active" },
      { $inc: { engagementCredits: 1 } },
      { session: expect.anything() }
    );
    expect(tx.endSession).toHaveBeenCalledTimes(1);
  });

  it("rejects Fire on the author's own post without writing", async () => {
    const tx = session();
    findById.mockReturnValueOnce(postQuery({
      author: new Types.ObjectId(userId),
      status: "active",
    }) as never);

    await expect(postService.firePost(postId, userId)).rejects.toMatchObject({
      statusCode: 403,
      message: "You cannot Fire your own post",
    });
    expect(createCredit).not.toHaveBeenCalled();
    expect(updateOne).not.toHaveBeenCalled();
    expect(tx.endSession).toHaveBeenCalledTimes(1);
  });

  it("does not increment the post when credit creation fails in the transaction", async () => {
    const tx = session();
    const transactionError = new Error("transaction write failed");
    findById.mockReturnValueOnce(postQuery({
      author: new Types.ObjectId(authorId),
      status: "active",
    }) as never);
    createCredit.mockRejectedValueOnce(transactionError);

    await expect(postService.firePost(postId, userId)).rejects.toBe(transactionError);
    expect(updateOne).not.toHaveBeenCalled();
    expect(tx.endSession).toHaveBeenCalledTimes(1);
  });

  it("rejects the transaction when the post counter update fails", async () => {
    const tx = session();
    const transactionError = new Error("post counter update failed");
    findById.mockReturnValueOnce(postQuery({
      author: new Types.ObjectId(authorId),
      status: "active",
    }) as never);
    createCredit.mockResolvedValueOnce([] as never);
    updateOne.mockRejectedValueOnce(transactionError);

    await expect(postService.firePost(postId, userId)).rejects.toBe(transactionError);
    expect(createCredit).toHaveBeenCalledTimes(1);
    expect(tx.endSession).toHaveBeenCalledTimes(1);
  });

  it("treats a concurrent duplicate-key race as already fired", async () => {
    const duplicateError = Object.assign(new Error("duplicate"), { code: 11000 });
    const withTransaction = jest.fn().mockRejectedValue(duplicateError);
    jest.spyOn(mongoose, "startSession").mockResolvedValue({
      withTransaction,
      endSession: jest.fn().mockResolvedValue(undefined),
    } as never);
    findById.mockReturnValueOnce({
      select: jest.fn().mockResolvedValue({
        author: new Types.ObjectId(authorId),
        engagementCredits: 9,
      }),
    } as never);
    findCredit.mockResolvedValue({ _id: new Types.ObjectId() } as never);

    await expect(postService.firePost(postId, userId)).resolves.toEqual({
      isFired: true,
      alreadyFired: true,
      engagementCredits: 9,
    });
    expect(updateOne).not.toHaveBeenCalled();
  });
});
