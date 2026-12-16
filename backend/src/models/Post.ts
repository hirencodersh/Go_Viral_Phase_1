import mongoose, { Schema, Types } from "mongoose";

export type PostMediaType = "image" | "video";
export type MediaProcessingStatus = "UPLOADING" | "VALIDATING" | "PROCESSING" | "READY" | "FAILED";

export interface RightsAttestation {
  userId: Types.ObjectId;
  timestamp: Date;
  ip: string;
  textVersion: string;
}

export interface PostMediaItemRecord {
  mediaUrl: string;
  originalUrl?: string;
  originalPublicId?: string;
  processedUrl?: string;
  processedPublicId?: string;
  profileGridUrl?: string;
  profileGridPublicId?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  format?: string;
  crop?: { x: number; y: number; width: number; height: number; aspectRatio: number };
}

export interface PostRecord {
  author: Types.ObjectId;
  mediaUrl: string;
  mediaType: PostMediaType;
  mediaItems?: PostMediaItemRecord[];
  originalUrl?: string;
  originalPublicId?: string;
  processedPublicId?: string;
  profileGridPublicId?: string;
  posterPublicId?: string;
  processedUrl?: string;
  profileGridUrl?: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  durationSeconds?: number;
  format?: string;
  processingStatus?: MediaProcessingStatus;
  processingError?: string;
  crop?: { x: number; y: number; width: number; height: number; aspectRatio: number };
  videoTrimStart?: number;
  videoTrimEnd?: number;
  videoCoverTime?: number;
  videoSoundEnabled?: boolean;
  videoCoverOriginalUrl?: string;
  videoCoverOriginalPublicId?: string;
  title?: string;
  caption: string;
  hashtags: string[];
  engagementCredits: number;
  rightsAttestation: RightsAttestation;
  status: "processing" | "active" | "deleted";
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
    mediaItems: {
      type: [new Schema<PostMediaItemRecord>({
        mediaUrl: { type: String, required: true, trim: true, maxlength: 2048 },
        originalUrl: { type: String, trim: true, maxlength: 2048 },
        originalPublicId: { type: String, trim: true, maxlength: 255 },
        processedUrl: { type: String, trim: true, maxlength: 2048 },
        processedPublicId: { type: String, trim: true, maxlength: 255 },
        profileGridUrl: { type: String, trim: true, maxlength: 2048 },
        profileGridPublicId: { type: String, trim: true, maxlength: 255 },
        width: { type: Number, min: 1 },
        height: { type: Number, min: 1 },
        aspectRatio: { type: Number, min: 0.01 },
        format: { type: String, trim: true, maxlength: 32 },
        crop: {
          x: { type: Number, min: 0 },
          y: { type: Number, min: 0 },
          width: { type: Number, min: 1 },
          height: { type: Number, min: 1 },
          aspectRatio: { type: Number, min: 0.01 },
        },
      }, { _id: false })],
      default: undefined,
      validate: {
        validator: (items: PostMediaItemRecord[] | undefined) => !items || items.length <= 5,
        message: "A post can contain up to 5 images",
      },
    },
    originalUrl: { type: String, trim: true, maxlength: 2048 },
    originalPublicId: { type: String, trim: true, maxlength: 255 },
    processedPublicId: { type: String, trim: true, maxlength: 255 },
    profileGridPublicId: { type: String, trim: true, maxlength: 255 },
    posterPublicId: { type: String, trim: true, maxlength: 255 },
    processedUrl: { type: String, trim: true, maxlength: 2048 },
    profileGridUrl: { type: String, trim: true, maxlength: 2048 },
    posterUrl: { type: String, trim: true, maxlength: 2048 },
    width: { type: Number, min: 1 },
    height: { type: Number, min: 1 },
    aspectRatio: { type: Number, min: 0.01 },
    durationSeconds: { type: Number, min: 0 },
    format: { type: String, trim: true, maxlength: 32 },
    processingStatus: {
      type: String,
      enum: ["UPLOADING", "VALIDATING", "PROCESSING", "READY", "FAILED"],
    },
    processingError: { type: String, trim: true, maxlength: 240 },
    crop: {
      x: { type: Number, min: 0 },
      y: { type: Number, min: 0 },
      width: { type: Number, min: 1 },
      height: { type: Number, min: 1 },
      aspectRatio: { type: Number, min: 0.01 },
    },
    videoTrimStart: { type: Number, min: 0 },
    videoTrimEnd: { type: Number, min: 0 },
    videoCoverTime: { type: Number, min: 0 },
    videoSoundEnabled: { type: Boolean, default: true },
    videoCoverOriginalUrl: { type: String, trim: true, maxlength: 2048 },
    videoCoverOriginalPublicId: { type: String, trim: true, maxlength: 255 },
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
    status: {
      type: String,
      enum: ["processing", "active", "deleted"],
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
