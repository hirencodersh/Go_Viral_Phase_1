import { Types } from "mongoose";
import { Follow } from "../src/models/Follow";
import { Profile } from "../src/models/Profile";
import { followService } from "../src/services/follow.service";

jest.mock("../src/models/Follow", () => ({
  Follow: {
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
    exists: jest.fn(),
    countDocuments: jest.fn(),
    find: jest.fn(),
  },
}));

jest.mock("../src/models/Profile", () => ({
  Profile: {
    findOne: jest.fn(),
    find: jest.fn(),
  },
}));

const followerId = "507f1f77bcf86cd799439011";
const creatorId = "507f1f77bcf86cd799439012";
const fanId = "507f1f77bcf86cd799439013";

describe("followService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("rejects self-follow", async () => {
    await expect(followService.follow(followerId, followerId)).rejects
      .toMatchObject({ statusCode: 400 });
  });

  it("rejects following a Fan-only account", async () => {
    jest.mocked(Profile.findOne).mockReturnValue({
      select: jest.fn().mockResolvedValue({ roles: ["fan"] }),
    } as never);

    await expect(followService.follow(followerId, fanId)).rejects
      .toMatchObject({ statusCode: 403 });
    expect(Follow.updateOne).not.toHaveBeenCalled();
  });

  it("allows following an account with the Creator role", async () => {
    jest.mocked(Profile.findOne).mockReturnValue({
      select: jest.fn().mockResolvedValue({ roles: ["fan", "creator"] }),
    } as never);
    jest.mocked(Follow.updateOne).mockResolvedValue({ acknowledged: true } as never);

    await expect(followService.follow(followerId, creatorId)).resolves
      .toEqual({ isFollowing: true });
    expect(Follow.updateOne).toHaveBeenCalled();
  });

  it("unfollows only the authenticated user's follow record", async () => {
    jest.mocked(Follow.deleteOne).mockResolvedValue({ deletedCount: 1 } as never);

    await expect(followService.unfollow(followerId, creatorId)).resolves
      .toEqual({ isFollowing: false });
    expect(Follow.deleteOne).toHaveBeenCalledWith({
      follower: new Types.ObjectId(followerId),
      following: new Types.ObjectId(creatorId),
    });
  });

  it("returns follower and following totals from follow records", async () => {
    jest.mocked(Follow.countDocuments)
      .mockResolvedValueOnce(4 as never)
      .mockResolvedValueOnce(7 as never);

    await expect(followService.getCounts(creatorId)).resolves.toEqual({
      followersCount: 4,
      followingCount: 7,
    });
    expect(Follow.countDocuments).toHaveBeenNthCalledWith(1, {
      following: new Types.ObjectId(creatorId),
    });
    expect(Follow.countDocuments).toHaveBeenNthCalledWith(2, {
      follower: new Types.ObjectId(creatorId),
    });
  });
});
