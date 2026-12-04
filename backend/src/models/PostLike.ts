import mongoose, { Schema, Types } from "mongoose";

export interface PostLikeRecord {
  post: Types.ObjectId;
  user: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const postLikeSchema = new Schema<PostLikeRecord>(
  {
    post: {
      type: Schema.Types.ObjectId,
      ref: "Post",
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true, versionKey: false }
);

postLikeSchema.index(
  { post: 1, user: 1 },
  { unique: true, name: "post_like_unique_pair" }
);

export const PostLike = mongoose.model<PostLikeRecord>("PostLike", postLikeSchema);
