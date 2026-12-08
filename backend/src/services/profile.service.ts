import {
  Profile,
  normalizeUserRoles,
  type UserRole,
} from "../models/Profile";
import { User } from "../models/User";
import { Post } from "../models/Post";
import { PostLike } from "../models/PostLike";
import { Follow } from "../models/Follow";
import { followService } from "./follow.service";
import { AppError } from "../utils/AppError";
import { Types } from "mongoose";
import { CONTENT_POLICY_TEXT, CONTENT_POLICY_VERSION } from "./contentPolicy";

export interface ProfileData {
  _id: string;
  fullName: string;
  username: string;
  email: string;
  profilePhoto: string;
  bio: string;
  roles: UserRole[];
}

export interface PublicProfileData {
  _id: string;
  fullName: string;
  username: string;
  profilePhoto: string;
  bio: string;
  roles: UserRole[];
  postCount: number;
  followersCount: number;
  followingCount: number;
  heat: number;
  isOwnProfile: boolean;
  isFollowing: boolean;
}

const duplicateUsername = (error: unknown): boolean => {
  if (typeof error === "object" && error !== null && "keyPattern" in error) {
    const keyPattern = (error as { keyPattern: Record<string, unknown> }).keyPattern;
    return "username" in keyPattern;
  }
  return false;
};

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toProfile = (
  user: { _id: { toString(): string }; email: string },
  profile: {
    fullName: string;
    username: string;
    profilePhoto: string;
    bio: string;
    roles: UserRole[];
  }
): ProfileData => ({
  _id: user._id.toString(),
  fullName: profile.fullName,
  username: profile.username,
  email: user.email,
  profilePhoto: profile.profilePhoto || "",
  bio: profile.bio || "",
  roles: normalizeUserRoles(profile.roles),
});

export const profileService = {
  async searchUsers(
    query: string,
    limit = 5
  ): Promise<Array<{ id: string; username: string; fullName: string }>> {
    const matcher = new RegExp(escapeRegex(query), "i");
    const profiles = await Profile.find({
      $or: [{ username: matcher }, { fullName: matcher }],
    })
      .sort({ username: 1 })
      .limit(limit)
      .select("user username fullName");

    return profiles.map((profile) => ({
      id: profile.user.toString(),
      username: profile.username,
      fullName: profile.fullName,
    }));
  },

  async getProfile(userId: string): Promise<ProfileData> {
    const [user, profile] = await Promise.all([
      User.findById(userId).select("email"),
      Profile.findOne({ user: userId }),
    ]);
    if (!user) throw new AppError(401, "Authentication is no longer valid");
    if (!profile) throw new AppError(404, "Profile not found");
    return toProfile(user, profile);
  },

  async updateProfile(
    userId: string,
    input: { fullName: string; username: string; bio: string }
  ): Promise<ProfileData> {
    try {
      const profile = await Profile.findOneAndUpdate(
        { user: userId },
        { fullName: input.fullName, username: input.username, bio: input.bio },
        { new: true, runValidators: true }
      );
      if (!profile) throw new AppError(404, "Profile not found");
      return await this.getProfile(userId);
    } catch (error) {
      if (duplicateUsername(error)) {
        throw new AppError(409, "Username is already taken");
      }
      throw error;
    }
  },

  async updateRoles(
    userId: string,
    roles: UserRole[],
    contentPolicyConfirmed: boolean,
    clientIp: string
  ): Promise<ProfileData> {
    if (roles.includes("creator")) {
      if (contentPolicyConfirmed !== true) {
        throw new AppError(400, "Content policy confirmation is required");
      }
      await User.updateOne(
        { _id: userId },
        {
          $set: {
            creatorContentPolicyConsent: {
              userId: new Types.ObjectId(userId),
              consentStatus: true,
              timestamp: new Date(),
              ip: clientIp,
              text: CONTENT_POLICY_TEXT,
              textVersion: CONTENT_POLICY_VERSION,
            },
          },
        }
      );
    }

    const profile = await Profile.findOneAndUpdate(
      { user: userId },
      { roles },
      { new: true, runValidators: true }
    );
    if (!profile) throw new AppError(404, "Profile not found");
    return this.getProfile(userId);
  },

  async updatePhoto(userId: string, profilePhoto: string): Promise<ProfileData> {
    const profile = await Profile.findOneAndUpdate(
      { user: userId },
      { profilePhoto },
      { new: true, runValidators: true }
    );
    if (!profile) throw new AppError(404, "Profile not found");
    return this.getProfile(userId);
  },

  async getPublicProfile(
    viewerId: string,
    profileUserId: string
  ): Promise<PublicProfileData> {
    if (!/^[a-f\d]{24}$/i.test(profileUserId)) {
      throw new AppError(400, "Invalid user ID");
    }
    const userObjectId = new Types.ObjectId(profileUserId);
    const viewerObjectId = new Types.ObjectId(viewerId);
    const profile = await Profile.findOne({ user: userObjectId });
    if (!profile) throw new AppError(404, "Profile not found");

    const [postCount, followCounts, heatResult, followingRecord] = await Promise.all([
      Post.countDocuments({ author: userObjectId, status: "active" }),
      followService.getCounts(profileUserId),
      Post.aggregate<{ heat: number }>([
        { $match: { author: userObjectId, status: "active" } },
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
      ]),
      viewerObjectId.equals(userObjectId)
        ? null
        : Follow.exists({ follower: viewerObjectId, following: userObjectId }),
    ]);

    return {
      _id: profileUserId,
      fullName: profile.fullName,
      username: profile.username,
      profilePhoto: profile.profilePhoto || "",
      bio: profile.bio || "",
      roles: normalizeUserRoles(profile.roles),
      postCount,
      followersCount: followCounts.followersCount,
      followingCount: followCounts.followingCount,
      heat: heatResult[0]?.heat || 0,
      isOwnProfile: viewerObjectId.equals(userObjectId),
      isFollowing: Boolean(followingRecord),
    };
  },
};
