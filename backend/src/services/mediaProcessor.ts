import { Worker } from "bullmq";
import Redis from "ioredis";
import sharp from "sharp";
import { execFile } from "child_process";
import { promisify } from "util";
import { mkdtemp, rm, stat } from "fs/promises";
import { createWriteStream } from "fs";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import os from "os";
import path from "path";
import type { HydratedDocument } from "mongoose";
import { Post, type PostRecord } from "../models/Post";
import { privateDownloadUrl, uploadProcessedAsset, uploadProcessedFile, destroyUploadedAsset } from "./cloudinary.service";
import type { MediaProcessingJob } from "./mediaQueue";

const execFileAsync = promisify(execFile);
const VIDEO_RATIO_ERROR = "Please upload a video between landscape 1.91:1 and vertical 9:16";
const safeProcessingError = (error: unknown) => {
  const message = error instanceof Error ? error.message : "";
  const allowed = [
    VIDEO_RATIO_ERROR,
    "Videos must be 5 minutes or shorter",
    "The cropped image must be at least 320px wide",
    "The selected image crop is invalid. Please adjust the crop and try again.",
    "Choose a supported image crop ratio: 1:1, 4:5, or 1.91:1",
    "The selected image is invalid or corrupted",
    "The video is invalid or has no playable video stream",
  ];
  return allowed.includes(message) ? message : "Could not process this media. Check the file and retry.";
};
type MediaPost = HydratedDocument<PostRecord>;

async function download(url: string, destination: string, timeoutMs: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok || !response.body) throw new Error("Could not download the original media from Cloudinary");
  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > 500 * 1024 * 1024) throw new Error("Media exceeds the 500 MB limit");
  await pipeline(Readable.fromWeb(response.body as import("stream/web").ReadableStream), createWriteStream(destination));
  if ((await stat(destination)).size > 500 * 1024 * 1024) throw new Error("Media exceeds the 500 MB limit");
}

async function processImage(post: MediaPost, inputPath: string) {
  const oriented = await sharp(inputPath, { limitInputPixels: 100_000_000 }).rotate().toBuffer();
  const metadata = await sharp(oriented).metadata();
  const sourceWidth = metadata.width || 0;
  const sourceHeight = metadata.height || 0;
  if (sourceWidth < 1 || sourceHeight < 1) throw new Error("The selected image is invalid or corrupted");
  const ratio = post.crop?.aspectRatio || 4 / 5;
  if (![1, 4 / 5, 1.91].some((allowed) => Math.abs(allowed - ratio) < 0.015)) {
    throw new Error("Choose a supported image crop ratio: 1:1, 4:5, or 1.91:1");
  }

  let left = 0;
  let top = 0;
  let width = sourceWidth;
  let height = sourceHeight;
  if (post.crop) {
    left = Math.round(post.crop.x);
    top = Math.round(post.crop.y);
    width = Math.round(post.crop.width);
    height = Math.round(post.crop.height);
    if (left < 0 || top < 0 || width < 1 || height < 1 || left + width > sourceWidth || top + height > sourceHeight || Math.abs(width / height - ratio) > 0.04) {
      throw new Error("The selected image crop is invalid. Please adjust the crop and try again.");
    }
  } else if (sourceWidth / sourceHeight > ratio) {
    width = Math.floor(sourceHeight * ratio);
    left = Math.floor((sourceWidth - width) / 2);
  } else {
    height = Math.floor(sourceWidth / ratio);
    top = Math.floor((sourceHeight - height) / 2);
  }

  const image = sharp(oriented).extract({ left, top, width, height });
  const scale = Math.min(1, 1080 / width);
  const outputWidth = Math.floor(width * scale);
  const outputHeight = Math.floor(height * scale);
  if (outputWidth < 320) throw new Error("The cropped image must be at least 320px wide");
  const processed = await image.resize({ width: outputWidth, height: outputHeight, fit: "fill", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  const gridWidth = Math.min(360, outputWidth, Math.floor(outputHeight * 0.75));
  const gridHeight = Math.floor(gridWidth / 0.75);
  const grid = await sharp(processed).resize(gridWidth, gridHeight, { fit: "cover", position: "centre", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  const main = await uploadProcessedAsset(processed, `${post.author.toString()}/posts/${post.id}/processed`, "image", "webp");
  let thumb;
  try {
    thumb = await uploadProcessedAsset(grid, `${post.author.toString()}/posts/${post.id}/profile-grid`, "image", "webp");
  } catch (error) {
    await destroyUploadedAsset(main.publicId, "image");
    throw error;
  }
  return {
    processedUrl: main.secureUrl,
    processedPublicId: main.publicId,
    profileGridUrl: thumb.secureUrl,
    profileGridPublicId: thumb.publicId,
    width: outputWidth,
    height: outputHeight,
    aspectRatio: outputWidth / outputHeight,
    format: "webp",
  };
}

interface ProbeStream { codec_type?: string; width?: number; height?: number; tags?: { rotate?: string }; side_data_list?: Array<{ rotation?: number }>; }
interface ProbeData { format?: { duration?: string }; streams?: ProbeStream[]; }

async function processVideo(post: MediaPost, inputPath: string, directory: string) {
  const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", inputPath], { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 });
  const probe = JSON.parse(stdout) as ProbeData;
  const streams = probe.streams || [];
  const video = streams.find((stream) => stream.codec_type === "video");
  const duration = Number(probe.format?.duration || 0);
  if (!video || !video.width || !video.height || !Number.isFinite(duration) || duration <= 0) throw new Error("The video is invalid or has no playable video stream");
  if (duration > 300) throw new Error("Videos must be 5 minutes or shorter");
  const rotation = Number(video.side_data_list?.find((item) => item.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0);
  const quarterTurn = Math.abs(rotation % 180) === 90;
  const displayWidth = quarterTurn ? video.height : video.width;
  const displayHeight = quarterTurn ? video.width : video.height;
  const aspectRatio = displayWidth / displayHeight;
  if (aspectRatio < 9 / 16 || aspectRatio > 1.91) throw new Error(VIDEO_RATIO_ERROR);
  const videoPath = path.join(directory, "processed.mp4");
  const posterPath = path.join(directory, "poster.jpg");
  await execFileAsync("ffmpeg", ["-y", "-i", inputPath, "-map", "0:v:0", "-map", "0:a?", "-map_metadata", "-1", "-map_chapters", "-1", "-filter_threads", "2", "-vf", "scale='min(1080,iw)':-2,fps=30", "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", videoPath], { timeout: 30 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 });
  const posterAt = duration <= 1 ? Math.min(0.1, duration / 2) : 1;
  await execFileAsync("ffmpeg", ["-y", "-ss", posterAt.toFixed(3), "-i", videoPath, "-frames:v", "1", "-vf", "scale='min(1080,iw)':-2", "-q:v", "3", posterPath], { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 });
  const outputProbe = await execFileAsync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", videoPath], { timeout: 30_000, maxBuffer: 1024 * 1024 });
  const outputStream = (JSON.parse(outputProbe.stdout) as ProbeData).streams?.[0];
  if (!outputStream?.width || !outputStream.height) throw new Error("Could not verify the processed video");
  const videoAsset = await uploadProcessedFile(videoPath, `${post.author.toString()}/posts/${post.id}/processed`, "video", "mp4");
  let posterAsset;
  try {
    posterAsset = await uploadProcessedFile(posterPath, `${post.author.toString()}/posts/${post.id}/poster`, "image", "jpg");
  } catch (error) {
    await destroyUploadedAsset(videoAsset.publicId, "video");
    throw error;
  }
  const gridPath = path.join(directory, "profile-grid.webp");
  let gridAsset;
  try {
    const posterMetadata = await sharp(posterPath).metadata();
    const gridWidth = Math.min(360, posterMetadata.width || 0, Math.floor((posterMetadata.height || 0) * 0.75));
    const gridHeight = Math.floor(gridWidth / 0.75);
    if (gridWidth < 1 || gridHeight < 1) throw new Error("Could not create the video profile thumbnail");
    await sharp(posterPath).resize(gridWidth, gridHeight, { fit: "cover", position: "centre", withoutEnlargement: true }).webp({ quality: 82 }).toFile(gridPath);
    gridAsset = await uploadProcessedFile(gridPath, `${post.author.toString()}/posts/${post.id}/profile-grid`, "image", "webp");
  } catch (error) {
    await Promise.all([
      destroyUploadedAsset(videoAsset.publicId, "video"),
      destroyUploadedAsset(posterAsset.publicId, "image"),
    ]);
    throw error;
  }
  return {
    processedUrl: videoAsset.secureUrl,
    processedPublicId: videoAsset.publicId,
    posterUrl: posterAsset.secureUrl,
    posterPublicId: posterAsset.publicId,
    profileGridUrl: gridAsset.secureUrl,
    profileGridPublicId: gridAsset.publicId,
    width: outputStream.width,
    height: outputStream.height,
    aspectRatio: outputStream.width / outputStream.height,
    durationSeconds: duration,
    format: "mp4",
  };
}

export async function processPostMedia(postId: string) {
  const post = await Post.findById(postId);
  if (!post) throw new Error("Post was not found in the media worker database");
  if (post.status === "deleted") return;
  const originalId = post.originalPublicId;
  let tempDirectory = "";
  let derivativeIds: Array<{ id: string; type: "image" | "video" }> = [];
  try {
    post.processingStatus = "VALIDATING";
    await post.save();
    if (!originalId) throw new Error("The uploaded original media is missing");
    tempDirectory = await mkdtemp(path.join(os.tmpdir(), "go-viral-media-"));
    const inputPath = path.join(tempDirectory, post.mediaType === "video" ? "original.mov" : "original.image");
    const originalFormat = post.originalUrl ? path.extname(new URL(post.originalUrl).pathname).slice(1) : "";
    if (!originalFormat) throw new Error("The original upload format is unavailable");
    const url = privateDownloadUrl(originalId, originalFormat, post.mediaType);
    console.info(`Media job ${postId}: downloading original ${post.mediaType}`);
    await download(url, inputPath, post.mediaType === "video" ? 15 * 60 * 1000 : 60 * 1000);
    console.info(`Media job ${postId}: original downloaded`);
    post.processingStatus = "PROCESSING";
    await post.save();
    const result = post.mediaType === "image"
      ? await processImage(post, inputPath)
      : await processVideo(post, inputPath, tempDirectory);
    if ("processedPublicId" in result) derivativeIds.push({ id: result.processedPublicId, type: post.mediaType === "video" ? "video" : "image" });
    if ("profileGridPublicId" in result) derivativeIds.push({ id: result.profileGridPublicId, type: "image" });
    if ("posterPublicId" in result && typeof result.posterPublicId === "string") derivativeIds.push({ id: result.posterPublicId, type: "image" });
    const processedPublicId = result.processedPublicId;
    const mediaUrl = result.processedUrl;
    const profileGridPublicId = "profileGridPublicId" in result ? result.profileGridPublicId : undefined;
    const posterPublicId = "posterPublicId" in result ? result.posterPublicId : undefined;
    const stored: Record<string, unknown> = { ...result };
    delete stored.processedPublicId;
    delete stored.profileGridPublicId;
    delete stored.posterPublicId;
    const updated = await Post.updateOne({ _id: postId, status: "processing" }, { $set: { ...stored, processedPublicId, profileGridPublicId, posterPublicId, processingStatus: "READY", processingError: "", status: "active", mediaUrl } });
    if (updated.matchedCount === 0) {
      await Promise.all(derivativeIds.map((asset) => destroyUploadedAsset(asset.id, asset.type)));
    }
  } catch (error) {
    await Promise.all(derivativeIds.map((asset) => destroyUploadedAsset(asset.id, asset.type)));
    await Post.updateOne({ _id: postId, status: "processing" }, { $set: { processingStatus: "FAILED", processingError: safeProcessingError(error) } });
    throw error;
  } finally {
    if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true });
  }
}

export const startMediaWorker = () => {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) throw new Error("REDIS_URL is required to start the media worker");
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const requestedConcurrency = Number(process.env.MEDIA_WORKER_CONCURRENCY || 1);
  const concurrency = Math.max(1, Math.min(2, Number.isFinite(requestedConcurrency) ? Math.trunc(requestedConcurrency) : 1));
  const worker = new Worker<MediaProcessingJob>("media-processing", (job) => processPostMedia(job.data.postId), {
    connection,
    concurrency,
  });
  worker.on("active", (job) => console.info(`Media job ${job.data.postId} started`));
  worker.on("completed", (job) => console.info(`Media job ${job.data.postId} completed`));
  worker.on("failed", (job, error) => console.error(`Media job ${job?.id || "unknown"} failed:`, error.message));
  return worker;
};

