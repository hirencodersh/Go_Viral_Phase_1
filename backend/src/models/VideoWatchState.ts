import mongoose, { Schema, Types } from "mongoose";

export interface VideoWatchStateRecord {
  userId: Types.ObjectId;
  postId: Types.ObjectId;
  qualifyingSeconds: number;
  lastSignalAt: Date;
  pausedAt: Date | null;
  lastPlaybackTime: number;
}

// A viewer's state expires one hour after its last playback signal. Updating
// lastSignalAt while playback is active keeps the state alive; paused sessions
// age out without requiring an application cleanup worker.
export const VIDEO_WATCH_STATE_TTL_SECONDS = 60 * 60;

const videoWatchStateSchema = new Schema<VideoWatchStateRecord>(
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
    qualifyingSeconds: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    lastSignalAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    pausedAt: {
      type: Date,
      default: null,
    },
    lastPlaybackTime: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  { versionKey: false }
);

videoWatchStateSchema.index(
  { userId: 1, postId: 1 },
  { unique: true, name: "video_watch_state_unique_user_post" }
);
videoWatchStateSchema.index(
  { lastSignalAt: 1 },
  {
    expireAfterSeconds: VIDEO_WATCH_STATE_TTL_SECONDS,
    name: "video_watch_state_inactive_ttl",
  }
);

export const VideoWatchState = mongoose.model<VideoWatchStateRecord>(
  "VideoWatchState",
  videoWatchStateSchema
);
