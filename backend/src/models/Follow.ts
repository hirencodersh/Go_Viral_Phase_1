import mongoose, { Schema, Types } from "mongoose";

export interface FollowRecord {
  follower: Types.ObjectId;
  following: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const followSchema = new Schema<FollowRecord>(
  {
    follower: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    following: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true, versionKey: false }
);

followSchema.index(
  { follower: 1, following: 1 },
  { unique: true, name: "follow_unique_pair" }
);
followSchema.index(
  { following: 1, createdAt: -1 },
  { name: "follow_followers" }
);
followSchema.index(
  { follower: 1, createdAt: -1 },
  { name: "follow_following" }
);

export const Follow = mongoose.model<FollowRecord>("Follow", followSchema);
