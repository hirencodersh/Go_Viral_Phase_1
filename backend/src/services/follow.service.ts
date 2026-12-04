import { Types } from "mongoose";
import { Follow } from "../models/Follow";
import { Profile } from "../models/Profile";
import { AppError } from "../utils/AppError";

const validateUserId = (userId: string): Types.ObjectId => {
  if (!/^[a-f\d]{24}$/i.test(userId)) {
    throw new AppError(400, "Invalid user ID");
  }
  return new Types.ObjectId(userId);
};

interface FollowUser {
  id: string;
  username: string;
  fullName: string;
  profilePhoto: string;
  roles: ("fan" | "creator")[];
  isFollowing: boolean;
}

export const followService = {
  async follow(followerId: string, followingId: string): Promise<{ isFollowing: true }> {
    const followerObjectId = validateUserId(followerId);
    const followingObjectId = validateUserId(followingId);
    if (followerObjectId.equals(followingObjectId)) {
      throw new AppError(400, "Users cannot follow themselves");
    }

    const targetProfile = await Profile.findOne({ user: followingObjectId }).select("roles");
    if (!targetProfile) throw new AppError(404, "User not found");
    if (!targetProfile.roles.includes("creator")) {
      throw new AppError(403, "Fan accounts cannot be followed");
    }

    try {
      await Follow.updateOne(
        { follower: followerObjectId, following: followingObjectId },
        { $setOnInsert: { follower: followerObjectId, following: followingObjectId } },
        { upsert: true }
      );
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        return { isFollowing: true };
      }
      throw error;
    }
    return { isFollowing: true };
  },

  async unfollow(followerId: string, followingId: string): Promise<{ isFollowing: false }> {
    const followerObjectId = validateUserId(followerId);
    const followingObjectId = validateUserId(followingId);
    await Follow.deleteOne({
      follower: followerObjectId,
      following: followingObjectId,
    });
    return { isFollowing: false };
  },

  async getStatus(followerId: string, followingId: string): Promise<{ isFollowing: boolean }> {
    const followerObjectId = validateUserId(followerId);
    const followingObjectId = validateUserId(followingId);
    const existing = await Follow.exists({
      follower: followerObjectId,
      following: followingObjectId,
    });
    return { isFollowing: Boolean(existing) };
  },

  async getCounts(userId: string): Promise<{ followersCount: number; followingCount: number }> {
    const objectId = validateUserId(userId);
    const [followersCount, followingCount] = await Promise.all([
      Follow.countDocuments({ following: objectId }),
      Follow.countDocuments({ follower: objectId }),
    ]);
    return { followersCount, followingCount };
  },

  async getFollowers(viewerId: string, userId: string): Promise<FollowUser[]> {
    const objectId = validateUserId(userId);
    const viewerObjectId = validateUserId(viewerId);
    const records = await Follow.find({ following: objectId })
      .sort({ createdAt: -1 })
      .select("follower")
      .limit(100);
    return this.getFollowUsers(viewerObjectId, records.map((record) => record.follower));
  },

  async getFollowing(viewerId: string, userId: string): Promise<FollowUser[]> {
    const objectId = validateUserId(userId);
    const viewerObjectId = validateUserId(viewerId);
    const records = await Follow.find({ follower: objectId })
      .sort({ createdAt: -1 })
      .select("following")
      .limit(100);
    return this.getFollowUsers(viewerObjectId, records.map((record) => record.following));
  },

  async getFollowUsers(
    viewerId: Types.ObjectId,
    userIds: Types.ObjectId[]
  ): Promise<FollowUser[]> {
    if (userIds.length === 0) return [];
    const profiles = await Profile.find({ user: { $in: userIds } })
      .select("user username fullName profilePhoto roles");
    const existingFollowing = await Follow.find({
      follower: viewerId,
      following: { $in: userIds },
    }).select("following");
    const followingIds = new Set(
      existingFollowing.map((record) => record.following.toString())
    );

    return profiles.map((profile) => ({
      id: profile.user.toString(),
      username: profile.username,
      fullName: profile.fullName,
      profilePhoto: profile.profilePhoto || "",
      roles: profile.roles,
      isFollowing: followingIds.has(profile.user.toString()),
    }));
  },
};
