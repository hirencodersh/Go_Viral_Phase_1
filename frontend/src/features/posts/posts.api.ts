import { apiClient } from "../../services/apiClient";
import { uploadMediaToCloudinary } from "../../services/cloudinaryUpload";
import { getPostMediaType } from "./postMedia";

export const POST_TITLE_MAX_LENGTH = 100;
export const POST_CAPTION_MAX_LENGTH = 2200;
export const COPYRIGHT_TEXT =
  "I own all rights to the audio, visuals and content in this upload.";

export interface PostAuthor {
  id: string;
  username: string;
  fullName: string;
  profilePhoto: string;
  roles: ("fan" | "creator")[];
}

export interface PostMediaItem {
  mediaUrl: string;
  profileGridUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  format?: string;
}

export interface Post {
  id: string;
  title: string;
  caption: string;
  hashtags: string[];
  engagementCredits: number;
  isLiked: boolean;
  mediaUrl: string;
  mediaType: "image" | "video";
  mediaItems?: PostMediaItem[];
  profileGridUrl?: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  durationSeconds?: number;
  processingStatus?: "UPLOADING" | "VALIDATING" | "PROCESSING" | "READY" | "FAILED";
  processingError?: string | null;
  status?: "processing" | "active";
  createdAt: string;
  author: PostAuthor;
}

export interface ExploreFeedPage {
  posts: Post[];
  nextCursor: string | null;
}

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

function normalizeUploadFilename(file: File): File {
  // JFIF is JPEG data, but Cloudinary and some image pipelines reject the
  // uncommon .jfif suffix even when the browser reports image/jpeg.
  if (/\.jfif$/i.test(file.name)) {
    return new File([file], file.name.replace(/\.jfif$/i, ".jpg"), {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  }
  return file;
}

export interface CropInstruction {
  x: number;
  y: number;
  width: number;
  height: number;
  aspectRatio: number;
}

export class PostProcessingError extends Error {
  readonly postId: string;
  constructor(postId: string, message: string) {
    super(message);
    this.name = "PostProcessingError";
    this.postId = postId;
  }
}

export class PostProcessingTimeoutError extends Error {
  readonly postId: string;
  readonly processingStatus: string;
  constructor(postId: string, processingStatus: string) {
    super("Upload accepted. Your media is still processing in the background. Check again later; don’t upload it again.");
    this.name = "PostProcessingTimeoutError";
    this.postId = postId;
    this.processingStatus = processingStatus;
  }
}

// Stop automatic polling promptly for long-running media jobs and let the user
// check again without re-enqueueing the post.
const PROCESSING_WAIT_TIMEOUT_MS = 90 * 1000;
const QUEUE_START_TIMEOUT_MS = 45 * 1000;

async function getCompletedPostOrThrow(postId: string): Promise<Post> {
  const status = await apiClient.get<ApiEnvelope<{ processingStatus: string; processingError: string | null }>>(
    `/posts/${encodeURIComponent(postId)}/processing`,
    { timeout: 15_000, headers: { "Cache-Control": "no-store" } }
  );
  const processingStatus = status.data.data.processingStatus;
  if (processingStatus === "READY") {
    const post = await apiClient.get<ApiEnvelope<Post>>(`/posts/${encodeURIComponent(postId)}`);
    return post.data.data;
  }
  if (processingStatus === "FAILED") {
    throw new PostProcessingError(postId, status.data.data.processingError || "Media processing failed. Retry when ready.");
  }
  throw new PostProcessingTimeoutError(postId, processingStatus);
}

async function waitForPost(postId: string): Promise<Post> {
  const deadline = Date.now() + PROCESSING_WAIT_TIMEOUT_MS;
  const initialTime = Date.now();
  // Video uploads and encoding are asynchronous; check less often so a long
  // encode does not create a steady stream of status requests.
  let delayMs = 10_000;
  let lastProcessingStatus = "UPLOADING";

  while (Date.now() < deadline) {
    try {
      return await getCompletedPostOrThrow(postId);
    } catch (error) {
      if (error instanceof PostProcessingError) throw error;
      if (!(error instanceof PostProcessingTimeoutError)) throw error;
      lastProcessingStatus = error.processingStatus;
    }
    if (lastProcessingStatus === "UPLOADING" && Date.now() - initialTime >= QUEUE_START_TIMEOUT_MS) {
      throw new PostProcessingTimeoutError(postId, lastProcessingStatus);
    }
    await new Promise((resolve) => window.setTimeout(resolve, Math.min(delayMs, deadline - Date.now())));
    delayMs = Math.min(30_000, delayMs * 2);
  }

  throw new PostProcessingTimeoutError(postId, lastProcessingStatus);
}

export const postsApi = {
  async getFeed(signal?: AbortSignal): Promise<Post[]> {
    const response = await apiClient.get<ApiEnvelope<Post[]>>("/posts", {
      signal,
    });
    return response.data.data;
  },

  async getExploreFeed(
    cursor?: string,
    signal?: AbortSignal
  ): Promise<ExploreFeedPage> {
    const response = await apiClient.get<ApiEnvelope<ExploreFeedPage>>(
      "/posts/explore",
      {
        params: { cursor, limit: 20 },
        signal,
      }
    );
    return response.data.data;
  },

  async createPost(
    input: {
      media: File | File[];
      title?: string;
      caption: string;
      copyrightConfirmed: true;
      crop?: CropInstruction;
      mediaCrops?: Array<CropInstruction | undefined>;
    },
    onProgress?: (progress: number) => void
  ): Promise<Post> {
    const files = Array.isArray(input.media) ? input.media : [input.media];
    if (files.length < 1 || files.length > 5) throw new Error("Choose between 1 and 5 images.");
    const mediaType = getPostMediaType(files[0]);
    if (!mediaType || files.some((file) => getPostMediaType(file) !== mediaType)) {
      throw new Error("Choose supported JPG, PNG, or WebP images, or one MP4/MOV video.");
    }
    if (files.length > 1 && mediaType !== "image") {
      throw new Error("A post can contain up to 5 images. Videos must be uploaded one at a time.");
    }
    const progress = files.map(() => 0);
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    const uploadedItems = await Promise.all(files.map((file, index) =>
      uploadMediaToCloudinary(
        normalizeUploadFilename(file),
        mediaType === "image" ? "post-image" : "post-video",
        (percent) => {
          progress[index] = percent;
          const uploadedBytes = files.reduce((total, current, itemIndex) =>
            total + current.size * progress[itemIndex] / 100, 0);
          onProgress?.(totalBytes ? Math.round(uploadedBytes / totalBytes * 100) : 0);
        }
      )
    ));
    const uploaded = uploadedItems[0];

    const response = await apiClient.post<ApiEnvelope<Post | { post: Post; processingStatus: string }>>(
      "/posts",
      {
        ...(files.length === 1 ? uploaded : {}),
        ...(files.length > 1 ? {
          mediaItems: uploadedItems.map((item, index) => ({
            ...item,
            ...(input.mediaCrops?.[index] ? { crop: input.mediaCrops[index] } : {}),
          })),
        } : {}),
        mediaType,
        title: input.title,
        caption: input.caption,
        copyrightConfirmed: input.copyrightConfirmed,
        crop: input.crop,
      }
    );
    const result = response.data.data;
    if ("post" in result) {
      if (result.post.mediaType === "video" && result.post.processingStatus !== "READY") {
        return waitForPost(result.post.id);
      }
      return result.post;
    }
    return waitForPost(result.id);
  },

  async retryProcessing(postId: string): Promise<Post> {
    await apiClient.post(`/posts/${encodeURIComponent(postId)}/retry`);
    return waitForPost(postId);
  },

  async checkProcessing(postId: string): Promise<Post> {
    return getCompletedPostOrThrow(postId);
  },

  async updatePost(
    postId: string,
    input: { caption: string }
  ): Promise<Post> {
    const response = await apiClient.patch<ApiEnvelope<Post>>(
      `/posts/${encodeURIComponent(postId)}`,
      {
        caption: input.caption,
      }
    );
    return response.data.data;
  },

  async deletePost(postId: string): Promise<void> {
    await apiClient.delete(`/posts/${encodeURIComponent(postId)}`);
  },

  async setPostLike(
    postId: string,
    isLiked: boolean
  ): Promise<{ isLiked: boolean; engagementCredits: number }> {
    const url = `/posts/${encodeURIComponent(postId)}/like`;
    const response = isLiked
      ? await apiClient.put<ApiEnvelope<{ isLiked: boolean; engagementCredits: number }>>(url)
      : await apiClient.delete<ApiEnvelope<{ isLiked: boolean; engagementCredits: number }>>(url);
    return response.data.data;
  },
};
