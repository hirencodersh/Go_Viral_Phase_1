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
import { Post, type PostMediaItemRecord, type PostRecord } from "../models/Post";
import { privateDownloadUrl, uploadProcessedAsset, uploadProcessedFile, destroyUploadedAsset } from "./cloudinary.service";
import type { MediaProcessingJob } from "./mediaQueue";
import { buildVideoEncodeArgs } from "./videoProcessing";

const execFileAsync = promisify(execFile);
const VIDEO_RATIO_ERROR = "Please upload a video between landscape 1.91:1 and vertical 9:16";
const VIDEO_COVER_WIDTH = 720;
const VIDEO_COVER_HEIGHT = 960; // 3:4, matching the profile grid tiles.
const VIDEO_TOOLS_MISSING_ERROR = "Video processing requires FFmpeg and FFprobe. Install them or set FFMPEG_PATH and FFPROBE_PATH.";
const ffmpegExecutable = process.env.FFMPEG_PATH?.trim() || "ffmpeg";
const ffprobeExecutable = process.env.FFPROBE_PATH?.trim() || "ffprobe";

function originalFormatFromUrl(url: string | undefined): string {
  if (!url) return "";
  const format = path.extname(new URL(url).pathname).slice(1).toLowerCase();
  // JFIF files contain JPEG data. Request and save the standard JPEG format
  // from Cloudinary so both its download endpoint and Sharp can decode it.
  return format === "jfif" ? "jpg" : format;
}

type CropGeometry = { x: number; y: number; width: number; height: number; aspectRatio: number };

// Hydrated Mongoose subdocuments surface an unset nested crop path as an empty
// object ({}), which is truthy but has no coordinates. Treat any crop without
// complete finite geometry as "no crop" so the default centered crop is used
// instead of NaN geometry.
function normalizeCrop(crop: unknown): CropGeometry | undefined {
  if (!crop || typeof crop !== "object") return undefined;
  const { x, y, width, height, aspectRatio } = crop as Partial<CropGeometry>;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number" ||
    typeof aspectRatio !== "number" ||
    ![x, y, width, height, aspectRatio].every(Number.isFinite)
  ) {
    return undefined;
  }
  return { x, y, width, height, aspectRatio };
}

function mediaItemToObject(item: PostMediaItemRecord): PostMediaItemRecord {
  const maybeDocument = item as PostMediaItemRecord & {
    toObject?: () => PostMediaItemRecord;
  };
  // Spreading a Mongoose subdocument directly only copies internal fields,
  // which would drop originalPublicId/originalUrl/crop on reprocessing.
  if (typeof maybeDocument.toObject === "function") {
    return maybeDocument.toObject();
  }
  return { ...item };
}

async function runMediaCommand(executable: string, args: string[], options: Parameters<typeof execFileAsync>[2]) {
  try {
    return await execFileAsync(executable, args, options);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      throw new Error(VIDEO_TOOLS_MISSING_ERROR);
    }
    throw error;
  }
}

const safeProcessingError = (error: unknown, step: string) => {
  const message = error instanceof Error ? error.message : "";
  const allowed = [
    VIDEO_RATIO_ERROR,
    VIDEO_TOOLS_MISSING_ERROR,
    "Videos must be 5 minutes or shorter",
    "The cropped image must be at least 320px wide",
    "The selected image crop is invalid. Please adjust the crop and try again.",
    "Choose a supported image crop ratio: 1:1, 4:5, or 1.91:1",
    "The selected image is invalid or corrupted",
    "The video is invalid or has no playable video stream",
  ];
  if (/unsupported image format|input file contains unsupported image/i.test(message)) {
    return "This image could not be decoded. Try saving it as JPG, PNG, or WebP and upload it again.";
  }
  if (message === "The original upload format is unavailable" || message === "The uploaded original media is missing") {
    return "The original image could not be located. Please upload the image again.";
  }
  if (allowed.includes(message)) return message;

  // Keep useful processor diagnostics for the post owner, while redacting
  // URLs and local paths that can appear in library errors.
  const detail = message
    .replace(/https?:\/\/\S+/gi, "[media service]")
    .replace(/[A-Za-z]:\\[^\s]*/g, "[local file]")
    .replace(/\/(?:[^\s/]+\/)+[^\s]*/g, "[local file]")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, 180);
  return detail
    ? `Media processing failed while ${step}: ${detail}`
    : `Media processing failed while ${step}. Check the image format and retry.`;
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

async function processImage(
  post: MediaPost,
  inputPath: string,
  crop: unknown = post.crop,
  assetSuffix = ""
) {
  const oriented = await sharp(inputPath, { limitInputPixels: 100_000_000 }).rotate().toBuffer();
  const metadata = await sharp(oriented).metadata();
  const sourceWidth = metadata.width || 0;
  const sourceHeight = metadata.height || 0;
  if (sourceWidth < 1 || sourceHeight < 1) throw new Error("The selected image is invalid or corrupted");
  const validCrop = normalizeCrop(crop);
  const ratio = validCrop?.aspectRatio || 4 / 5;
  if (![1, 4 / 5, 1.91].some((allowed) => Math.abs(allowed - ratio) < 0.015)) {
    throw new Error("Choose a supported image crop ratio: 1:1, 4:5, or 1.91:1");
  }

  let left = 0;
  let top = 0;
  let width = sourceWidth;
  let height = sourceHeight;
  if (validCrop) {
    left = Math.round(validCrop.x);
    top = Math.round(validCrop.y);
    width = Math.round(validCrop.width);
    height = Math.round(validCrop.height);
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
  const main = await uploadProcessedAsset(processed, `${post.author.toString()}/posts/${post.id}/processed${assetSuffix}`, "image", "webp");
  let thumb;
  try {
    thumb = await uploadProcessedAsset(grid, `${post.author.toString()}/posts/${post.id}/profile-grid${assetSuffix}`, "image", "webp");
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
  console.info(`Media job ${post.id}: probing video`);
  const { stdout } = await runMediaCommand(ffprobeExecutable, ["-v", "error", "-show_streams", "-show_format", "-of", "json", inputPath], { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 });
  const probe = JSON.parse(stdout.toString()) as ProbeData;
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
  const trimStart = post.videoTrimStart ?? 0;
  const trimEnd = post.videoTrimEnd ?? duration;
  if (!Number.isFinite(trimStart) || !Number.isFinite(trimEnd) || trimStart < 0 || trimEnd > duration || trimEnd <= trimStart) {
    throw new Error("The selected video trim range is invalid");
  }
  const clipDuration = trimEnd - trimStart;
  const coverTime = post.videoCoverTime ?? Math.min(Math.max(0, duration - 0.05), trimStart + 1);
  if (!Number.isFinite(coverTime) || coverTime < 0 || coverTime > duration) {
    throw new Error("The selected video cover frame is invalid");
  }
  const videoPath = path.join(directory, "processed.mp4");
  const posterPath = path.join(directory, "poster.jpg");
  // Prioritize encoding speed for 1440p/4K originals after they are downscaled
  // to 1080p. This can produce somewhat larger output files than veryfast.
  const encodingPreset = Math.max(displayWidth, displayHeight) > 1920 ? "ultrafast" : "veryfast";
  console.info(`Media job ${post.id}: encoding video (${clipDuration.toFixed(2)}s, ${displayWidth}x${displayHeight}, ${encodingPreset})`);
  await runMediaCommand(ffmpegExecutable, buildVideoEncodeArgs({
    inputPath,
    outputPath: videoPath,
    trimStart,
    trimEnd,
    includeAudio: post.videoSoundEnabled !== false,
    encodingPreset,
  }), { timeout: 30 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 });
  const outputProbe = await runMediaCommand(ffprobeExecutable, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", videoPath], { timeout: 30_000, maxBuffer: 1024 * 1024 });
  const outputStream = (JSON.parse(outputProbe.stdout.toString()) as ProbeData).streams?.[0];
  if (!outputStream?.width || !outputStream.height) throw new Error("Could not verify the processed video");
  console.info(`Media job ${post.id}: creating poster`);
  if (post.videoCoverOriginalPublicId && post.videoCoverOriginalUrl) {
    const coverFormat = originalFormatFromUrl(post.videoCoverOriginalUrl);
    if (!coverFormat) throw new Error("The selected cover photo format is unavailable");
    const coverPath = path.join(directory, `cover.${coverFormat}`);
    await download(privateDownloadUrl(post.videoCoverOriginalPublicId, coverFormat, "image"), coverPath, 60_000);
    await sharp(coverPath, { limitInputPixels: 100_000_000 }).rotate()
      .resize(VIDEO_COVER_WIDTH, VIDEO_COVER_HEIGHT, { fit: "cover", position: "centre" })
      .jpeg({ quality: 88 }).toFile(posterPath);
  } else {
    const posterAt = Math.min(coverTime, Math.max(0, duration - 0.05));
    const posterFilter = `scale=${VIDEO_COVER_WIDTH}:${VIDEO_COVER_HEIGHT}:force_original_aspect_ratio=increase,crop=${VIDEO_COVER_WIDTH}:${VIDEO_COVER_HEIGHT}`;
    await runMediaCommand(ffmpegExecutable, ["-y", "-ss", posterAt.toFixed(3), "-i", inputPath, "-frames:v", "1", "-vf", posterFilter, "-q:v", "3", posterPath], { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 });
  }
  console.info(`Media job ${post.id}: uploading processed video and thumbnails`);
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
    durationSeconds: clipDuration,
    format: "mp4",
  };
}

export async function processPostMedia(postId: string) {
  const post = await Post.findById(postId);
  if (!post) throw new Error("Post was not found in the media worker database");
  if (post.status === "deleted") return;
  const hasImageItems = post.mediaType === "image" && Boolean(post.mediaItems?.length);
  const originalId = post.originalPublicId || post.mediaItems?.[0]?.originalPublicId;
  let tempDirectory = "";
  let derivativeIds: Array<{ id: string; type: "image" | "video" }> = [];
  let processingStep = "validating the upload";
  try {
    post.processingStatus = "VALIDATING";
    await post.save();
    if (!originalId) throw new Error("The uploaded original media is missing");
    tempDirectory = await mkdtemp(path.join(os.tmpdir(), "go-viral-media-"));
    let result: Awaited<ReturnType<typeof processImage>> | Awaited<ReturnType<typeof processVideo>>;
    let processedImageItems: PostMediaItemRecord[] | undefined;
    if (hasImageItems && post.mediaItems) {
      processedImageItems = [];
      post.processingStatus = "PROCESSING";
      await post.save();
      for (const [index, item] of post.mediaItems.entries()) {
        const itemOriginalId = item.originalPublicId;
        const originalFormat = originalFormatFromUrl(item.originalUrl);
        if (!itemOriginalId || !originalFormat) throw new Error("The uploaded original media is missing");
        const inputPath = path.join(tempDirectory, `original-${index}.${originalFormat}`);
        processingStep = `downloading image ${index + 1} of ${post.mediaItems.length}`;
        console.info(`Media job ${postId}: downloading image ${index + 1}/${post.mediaItems.length}`);
        await download(privateDownloadUrl(itemOriginalId, originalFormat, "image"), inputPath, 60 * 1000);
        processingStep = `decoding image ${index + 1} of ${post.mediaItems.length}`;
        const itemObject = mediaItemToObject(item);
        const itemCrop = normalizeCrop(itemObject.crop);
        const itemWithoutCrop: Partial<PostMediaItemRecord> = { ...itemObject };
        delete itemWithoutCrop.crop;
        const processed = await processImage(post, inputPath, itemCrop, `-${index + 1}`);
        derivativeIds.push(
          { id: processed.processedPublicId, type: "image" },
          { id: processed.profileGridPublicId, type: "image" }
        );
        processedImageItems.push({
          ...itemWithoutCrop,
          ...(itemCrop ? { crop: itemCrop } : {}),
          ...processed,
        } as PostMediaItemRecord);
      }
      result = processedImageItems[0] as Awaited<ReturnType<typeof processImage>>;
    } else {
      const inputPath = path.join(tempDirectory, post.mediaType === "video" ? "original.mov" : "original.image");
      const originalFormat = originalFormatFromUrl(post.originalUrl);
      if (!originalFormat) throw new Error("The original upload format is unavailable");
      const url = privateDownloadUrl(originalId, originalFormat, post.mediaType);
      processingStep = `downloading the original ${post.mediaType}`;
      console.info(`Media job ${postId}: downloading original ${post.mediaType}`);
      await download(url, inputPath, post.mediaType === "video" ? 15 * 60 * 1000 : 60 * 1000);
      console.info(`Media job ${postId}: original downloaded`);
      post.processingStatus = "PROCESSING";
      await post.save();
      processingStep = post.mediaType === "image" ? "decoding the image" : "converting the video";
      result = post.mediaType === "image"
        ? await processImage(post, inputPath)
        : await processVideo(post, inputPath, tempDirectory);
      if ("processedPublicId" in result) derivativeIds.push({ id: result.processedPublicId, type: post.mediaType === "video" ? "video" : "image" });
      if ("profileGridPublicId" in result) derivativeIds.push({ id: result.profileGridPublicId, type: "image" });
      if ("posterPublicId" in result && typeof result.posterPublicId === "string") derivativeIds.push({ id: result.posterPublicId, type: "image" });
    }
    const processedPublicId = result.processedPublicId;
    const mediaUrl = result.processedUrl;
    const profileGridPublicId = "profileGridPublicId" in result ? result.profileGridPublicId : undefined;
    const posterPublicId = "posterPublicId" in result ? result.posterPublicId : undefined;
    const stored: Record<string, unknown> = {
      ...result,
      ...(processedImageItems ? { mediaItems: processedImageItems } : {}),
    };
    delete stored.processedPublicId;
    delete stored.profileGridPublicId;
    delete stored.posterPublicId;
    const updated = await Post.updateOne({ _id: postId, status: { $in: ["processing", "active"] } }, { $set: { ...stored, processedPublicId, profileGridPublicId, posterPublicId, processingStatus: "READY", processingError: "", status: "active", mediaUrl } });
    if (updated.matchedCount === 0) {
      await Promise.all(derivativeIds.map((asset) => destroyUploadedAsset(asset.id, asset.type)));
    }
  } catch (error) {
    console.error(`Media job ${postId} failed:`, error instanceof Error ? error.message : "Unknown processing error");
    await Promise.all(derivativeIds.map((asset) => destroyUploadedAsset(asset.id, asset.type)));
    const hadPublishedMedia = Boolean(
      post.processedUrl || post.mediaItems?.some((item) => item.processedUrl)
    );
    const imageSources = post.mediaItems?.length
      ? post.mediaItems.map((item) => item.originalUrl || item.mediaUrl)
      : post.mediaType === "image" && post.originalUrl
        ? [post.originalUrl]
        : [];
    const canPublishOriginalImages = post.mediaType === "image"
      && imageSources.length > 0
      && imageSources.every(Boolean)
      && ![
        "The selected image is invalid or corrupted",
        "The cropped image must be at least 320px wide",
        "The selected image crop is invalid. Please adjust the crop and try again.",
        "Choose a supported image crop ratio: 1:1, 4:5, or 1.91:1",
        "Media exceeds the 500 MB limit",
      ].includes(error instanceof Error ? error.message : "");

    if (canPublishOriginalImages) {
      const fallbackMediaItems = post.mediaItems?.map((item) => {
        const itemObject = mediaItemToObject(item);
        const crop = normalizeCrop(itemObject.crop);
        return {
          mediaUrl: item.originalUrl || item.mediaUrl,
          originalUrl: item.originalUrl,
          originalPublicId: item.originalPublicId,
          ...(crop ? { crop } : {}),
        };
      });
      await Post.updateOne(
        { _id: postId, status: { $in: ["processing", "active"] } },
        {
          $set: {
            mediaUrl: imageSources[0],
            ...(fallbackMediaItems ? { mediaItems: fallbackMediaItems } : {}),
            processingStatus: "READY",
            processingError: "",
            status: "active",
          },
          $unset: {
            processedUrl: "",
            processedPublicId: "",
            profileGridUrl: "",
            profileGridPublicId: "",
            posterUrl: "",
            posterPublicId: "",
          },
        }
      );
      console.warn(`Media job ${postId}: published verified original image${imageSources.length > 1 ? "s" : ""} after optimization failed`);
      return;
    }
    await Post.updateOne(
      { _id: postId, status: { $in: ["processing", "active"] } },
      {
        $set: {
          processingStatus: "FAILED",
          processingError: safeProcessingError(error, processingStep),
          ...(hadPublishedMedia ? { status: "active" } : {}),
        },
      }
    );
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

