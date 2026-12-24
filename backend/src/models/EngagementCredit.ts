import mongoose, { Schema, Types } from "mongoose";

export type EngagementCreditType = "fire" | "watch15" | "watch30";

export interface EngagementCreditRecord {
  userId: Types.ObjectId;
  postId: Types.ObjectId;
  type: EngagementCreditType;
  value: number;
  createdAt: Date;
}

const engagementCreditSchema = new Schema<EngagementCreditRecord>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: "Post",
      required: true,
    },
    type: {
      type: String,
      enum: ["fire", "watch15", "watch30"],
      required: true,
    },
    value: {
      type: Number,
      required: true,
      min: 0,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { versionKey: false }
);

engagementCreditSchema.index(
  { userId: 1, postId: 1, type: 1 },
  { unique: true, name: "engagement_credit_unique_user_post_type" }
);
engagementCreditSchema.index(
  { userId: 1, type: 1 },
  { name: "engagement_credit_by_user_type" }
);

export const EngagementCredit = mongoose.model<EngagementCreditRecord>(
  "EngagementCredit",
  engagementCreditSchema
);
