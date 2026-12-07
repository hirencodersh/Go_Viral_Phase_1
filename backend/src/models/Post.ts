import mongoose, { Schema, Types } from "mongoose";

export type PostMediaType = "image" | "video";

export interface RightsAttestation {
  userId: Types.ObjectId;
  timestamp: Date;
  ip: string;
  textVersion: string;
}

export interface ContentPolicyAttestation {
  userId: Types.ObjectId;
  consentStatus: boolean;
  timestamp: Date;
  ip: string;
  text: string;
  textVersion: string;
}

export interface PostRecord {
  author: Types.ObjectId;
  mediaUrl: string;
  mediaType: PostMediaType;
  title?: string;
  caption: string;
  hashtags: string[];
  engagementCredits: number;
  rightsAttestation: RightsAttestation;
  contentPolicyAttestation: ContentPolicyAttestation;
  status: "active" | "deleted";
  createdAt: Date;
  updatedAt: Date;
}

const postSchema = new Schema<PostRecord>(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    mediaUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    mediaType: {
      type: String,
      required: true,
      enum: ["image", "video"],
    },
    title: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    caption: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2200,
    },
    hashtags: {
      type: [String],
      default: [],
    },
    engagementCredits: {
      type: Number,
      default: 0,
      min: 0,
    },
    rightsAttestation: {
      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      timestamp: { type: Date, required: true },
      ip: { type: String, required: true, trim: true, maxlength: 128 },
      textVersion: { type: String, required: true, trim: true, maxlength: 256 },
    },
    contentPolicyAttestation: {
      userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
      consentStatus: { type: Boolean, required: true },
      timestamp: { type: Date, required: true },
      ip: { type: String, required: true, trim: true, maxlength: 128 },
      text: { type: String, required: true, trim: true, maxlength: 256 },
      textVersion: { type: String, required: true, trim: true, maxlength: 64 },
    },
    status: {
      type: String,
      enum: ["active", "deleted"],
      default: "active",
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

postSchema.index({ createdAt: -1 }, { name: "posts_feed_created_at" });
postSchema.index(
  { createdAt: -1, _id: -1 },
  { name: "posts_explore_cursor" }
);
postSchema.index({ author: 1, createdAt: -1 }, { name: "posts_by_author" });
postSchema.index(
  { author: 1, status: 1, createdAt: -1 },
  { name: "posts_by_author_status" }
);
postSchema.index(
  { status: 1, createdAt: -1, _id: -1 },
  { name: "posts_active_feed" }
);

export const Post = mongoose.model<PostRecord>("Post", postSchema);
