import { Queue } from "bullmq";
import Redis from "ioredis";

export interface MediaProcessingJob {
  postId: string;
}

export const MEDIA_QUEUE_UNAVAILABLE_MESSAGE =
  "Redis is unavailable. Start Redis and the media worker, then retry processing.";

let redis: Redis | undefined;
let queue: Queue<MediaProcessingJob> | undefined;

const createRedisConnection = (redisUrl: string) => {
  const connection = new Redis(redisUrl, {
    // BullMQ requires unlimited per-request retries, so cap connection retries
    // separately. Otherwise enqueueMediaProcessing can leave POST /posts pending
    // forever when Redis is unavailable.
    maxRetriesPerRequest: null,
    connectTimeout: 3_000,
    retryStrategy: (attempt) =>
      attempt > 3 ? null : Math.min(attempt * 500, 1_500),
  });
  connection.on("error", (error) => {
    console.error("Media Redis connection error:", error.message);
  });
  return connection;
};

const getQueue = () => {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) throw new Error("REDIS_URL is required for media processing");
  if (!redis || redis.status === "end") {
    redis = createRedisConnection(redisUrl);
    queue = undefined;
  }
  if (!queue) queue = new Queue<MediaProcessingJob>("media-processing", { connection: redis });
  return queue;
};

export const enqueueMediaProcessing = async (postId: string) => {
  const mediaQueue = getQueue();
  const existingJob = await mediaQueue.getJob(postId);
  if (existingJob) {
    const state = await existingJob.getState();
    if (["waiting", "active", "delayed", "waiting-children", "prioritized", "paused"].includes(state)) {
      return existingJob;
    }
    await existingJob.remove();
  }

  return mediaQueue.add("process-post-media", { postId }, {
    jobId: postId,
    attempts: 1,
    removeOnComplete: 100,
    removeOnFail: 100,
  });
};

export const closeMediaQueue = async () => {
  await queue?.close();
  await redis?.quit();
  queue = undefined;
  redis = undefined;
};
