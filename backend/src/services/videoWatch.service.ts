import mongoose, { Types } from "mongoose";
import { EngagementCredit } from "../models/EngagementCredit";
import { Post } from "../models/Post";
import { VideoWatchState } from "../models/VideoWatchState";
import { AppError } from "../utils/AppError";

export type VideoWatchSignal = {
  signal: "watching" | "stopped";
  playbackTime: number;
  playbackRate: number;
};

export const WATCH_HEARTBEAT_INTERVAL_MS = 5_000;
export const WATCH_NETWORK_TOLERANCE_MS = 2_000;
export const WATCH_MAX_HEARTBEAT_GAP_MS =
  WATCH_HEARTBEAT_INTERVAL_MS + WATCH_NETWORK_TOLERANCE_MS;
export const WATCH_RESUME_WINDOW_MS = 5_000;

const WATCH_MILESTONES: Array<{ seconds: number; type: "watch15" | "watch30" }> = [
  { seconds: 15, type: "watch15" },
  { seconds: 30, type: "watch30" },
];

export const getUnawardedWatchCredits = (
  qualifyingSeconds: number,
  alreadyAwarded: Iterable<"watch15" | "watch30">,
  durationSeconds: number
): Array<"watch15" | "watch30"> => {
  const existing = new Set(alreadyAwarded);
  return WATCH_MILESTONES
    .filter(
      ({ seconds, type }) =>
        durationSeconds >= seconds &&
        qualifyingSeconds >= seconds &&
        !existing.has(type)
    )
    .map(({ type }) => type);
};

export interface WatchStateValues {
  qualifyingSeconds: number;
  lastSignalAt: Date;
  pausedAt: Date | null;
  lastPlaybackTime: number;
}

const getObjectId = (value: string, label: string): Types.ObjectId => {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new AppError(400, `Invalid ${label}`);
  return new Types.ObjectId(value);
};

const isNormalPlaybackInterval = (
  state: WatchStateValues,
  signal: VideoWatchSignal,
  elapsedMs: number
): boolean => {
  if (signal.playbackRate !== 1 || elapsedMs <= 0) return false;
  const mediaElapsed = signal.playbackTime - state.lastPlaybackTime;
  const elapsedSeconds = elapsedMs / 1000;
  return (
    mediaElapsed > 0 &&
    mediaElapsed >= Math.max(0, elapsedSeconds - 2) &&
    mediaElapsed <= elapsedSeconds + 1.5
  );
};

const creditableIntervalMs = (
  state: WatchStateValues,
  signal: VideoWatchSignal,
  elapsedMs: number
): number | null => {
  if (!isNormalPlaybackInterval(state, signal, elapsedMs)) return null;
  const mediaElapsedMs =
    (signal.playbackTime - state.lastPlaybackTime) * 1000;
  return Math.min(elapsedMs, WATCH_HEARTBEAT_INTERVAL_MS, mediaElapsedMs);
};

const roundSeconds = (seconds: number): number =>
  Math.round(Math.max(0, seconds) * 1000) / 1000;

export const advanceWatchState = (
  previous: WatchStateValues,
  signal: VideoWatchSignal,
  now: Date
): WatchStateValues => {
  const elapsedMs = Math.max(0, now.getTime() - previous.lastSignalAt.getTime());
  let qualifyingSeconds = previous.qualifyingSeconds;
  let pausedAt = previous.pausedAt;

  if (signal.signal === "watching" && signal.playbackRate !== 1) {
    const pauseStart = pausedAt ?? now;
    if (now.getTime() - pauseStart.getTime() > WATCH_RESUME_WINDOW_MS) {
      qualifyingSeconds = 0;
    }
    return {
      qualifyingSeconds,
      lastSignalAt: now,
      pausedAt: pauseStart,
      lastPlaybackTime: signal.playbackTime,
    };
  }

  if (signal.signal === "stopped") {
    if (pausedAt === null) {
      const creditableMs = creditableIntervalMs(previous, signal, elapsedMs);
      if (elapsedMs <= WATCH_MAX_HEARTBEAT_GAP_MS && creditableMs !== null) {
        qualifyingSeconds = roundSeconds(
          qualifyingSeconds + creditableMs / 1000
        );
      } else if (elapsedMs > WATCH_RESUME_WINDOW_MS) {
        qualifyingSeconds = 0;
      }
      pausedAt = now;
    }
    return {
      qualifyingSeconds,
      lastSignalAt: now,
      pausedAt,
      lastPlaybackTime: signal.playbackTime,
    };
  }

  if (pausedAt !== null) {
    if (now.getTime() - pausedAt.getTime() > WATCH_RESUME_WINDOW_MS) {
      qualifyingSeconds = 0;
    }
    return {
      qualifyingSeconds,
      lastSignalAt: now,
      pausedAt: null,
      lastPlaybackTime: signal.playbackTime,
    };
  }

  if (elapsedMs > WATCH_MAX_HEARTBEAT_GAP_MS) {
    if (elapsedMs > WATCH_RESUME_WINDOW_MS) qualifyingSeconds = 0;
  } else if (creditableIntervalMs(previous, signal, elapsedMs) !== null) {
    const creditableMs = creditableIntervalMs(previous, signal, elapsedMs)!;
    // Count at most one scheduled heartbeat interval, even if the request was
    // delayed. Client supplied durations and milestone claims are never used.
    qualifyingSeconds = roundSeconds(
      qualifyingSeconds + creditableMs / 1000
    );
  } else {
    return {
      qualifyingSeconds:
        elapsedMs > WATCH_RESUME_WINDOW_MS ? 0 : qualifyingSeconds,
      lastSignalAt: now,
      pausedAt: now,
      lastPlaybackTime: signal.playbackTime,
    };
  }

  return {
    qualifyingSeconds,
    lastSignalAt: now,
    pausedAt: null,
    lastPlaybackTime: signal.playbackTime,
  };
};

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

export const videoWatchService = {
  async signal(
    postId: string,
    userId: string,
    signal: VideoWatchSignal
  ): Promise<{
    isWatching: boolean;
    qualifyingSeconds: number;
    awardedCredits: Array<"watch15" | "watch30">;
    engagementCredits: number;
  }> {
    const postObjectId = getObjectId(postId, "post ID");
    const userObjectId = getObjectId(userId, "user ID");

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const session = await mongoose.startSession();
      let result: {
        qualifyingSeconds: number;
        isWatching: boolean;
        awardedCredits: Array<"watch15" | "watch30">;
      } | undefined;

      try {
        await session.withTransaction(async () => {
          const post = await Post.findById(postObjectId)
            .select("author mediaType status durationSeconds")
            .session(session);
          if (!post || post.status === "deleted") {
            throw new AppError(404, "Post not found");
          }
          if (post.mediaType !== "video") {
            throw new AppError(400, "Watch credits are only available for video posts");
          }
          if (post.status !== "active") {
            throw new AppError(409, "This video is still being processed");
          }
          if (post.author.toString() === userObjectId.toString()) {
            throw new AppError(403, "You cannot earn watch credits on your own video");
          }

          const now = new Date();
          let watchState = await VideoWatchState.findOne({
            userId: userObjectId,
            postId: postObjectId,
          }).session(session);

          let nextState: WatchStateValues;
          if (!watchState) {
            nextState = {
              qualifyingSeconds: 0,
              lastSignalAt: now,
              pausedAt:
                signal.signal === "stopped" || signal.playbackRate !== 1
                  ? now
                  : null,
              lastPlaybackTime: signal.playbackTime,
            };
            const [created] = await VideoWatchState.create(
              [{
                userId: userObjectId,
                postId: postObjectId,
                ...nextState,
              }],
              { session }
            );
            watchState = created;
          } else {
            nextState = advanceWatchState(watchState, signal, now);
            await VideoWatchState.updateOne(
              { _id: watchState._id },
              { $set: nextState },
              { session }
            );
          }

          const existingCredits = await EngagementCredit.find({
            userId: userObjectId,
            postId: postObjectId,
            type: { $in: ["watch15", "watch30"] },
          }).select("type").session(session);
          const newTypes = getUnawardedWatchCredits(
            nextState.qualifyingSeconds,
            existingCredits
              .map((credit) => credit.type)
              .filter((type): type is "watch15" | "watch30" =>
                type === "watch15" || type === "watch30"
              ),
            post.durationSeconds || 0
          );

          if (newTypes.length > 0) {
            await EngagementCredit.create(
              newTypes.map((type) => ({
                userId: userObjectId,
                postId: postObjectId,
                type,
                value: 1,
                createdAt: now,
              })),
              { session }
            );
            const update = await Post.updateOne(
              { _id: postObjectId, status: "active" },
              { $inc: { engagementCredits: newTypes.length } },
              { session }
            );
            if (update.matchedCount !== 1) {
              throw new AppError(409, "This video is no longer available");
            }
          }

          result = {
            qualifyingSeconds: nextState.qualifyingSeconds,
            isWatching: nextState.pausedAt === null,
            awardedCredits: Array.from(
              new Set([
                ...existingCredits
                  .map((credit) => credit.type)
                  .filter((type): type is "watch15" | "watch30" =>
                    type === "watch15" || type === "watch30"
                  ),
                ...newTypes,
              ])
            ),
          };
        });

        if (!result) throw new AppError(500, "Watch signal could not be processed");
        const post = await Post.findById(postObjectId).select("engagementCredits");
        if (!post) throw new AppError(404, "Post not found");
        return {
          ...result,
          engagementCredits: post.engagementCredits || 0,
        };
      } catch (error) {
        if (isDuplicateKeyError(error) && attempt < 2) continue;
        throw error;
      } finally {
        await session.endSession();
      }
    }

    throw new AppError(409, "Watch signal conflicted with another request; retry shortly");
  },
};
