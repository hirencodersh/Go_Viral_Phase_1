import { apiClient } from "../../services/apiClient";
import { uploadMediaToCloudinary } from "../../services/cloudinaryUpload";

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

export interface Post {
  id: string;
  title: string;
  caption: string;
  hashtags: string[];
  engagementCredits: number;
  isLiked: boolean;
  mediaUrl: string;
  mediaType: "image" | "video";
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
    super("This post is still processing. Check again in a moment.");
    this.name = "PostProcessingTimeoutError";
    this.postId = postId;
    this.processingStatus = processingStatus;
  }
}

const PROCESSING_WAIT_TIMEOUT_MS = 5 * 60 * 1000;
const QUEUE_START_TIMEOUT_MS = 45 * 1000;

async function waitForPost(postId: string): Promise<Post> {
  const deadline = Date.now() + PROCESSING_WAIT_TIMEOUT_MS;
  const initialTime = Date.now();
  let delayMs = 3000;
  let lastProcessingStatus = "UPLOADING";

  while (Date.now() < deadline) {
    const status = await apiClient.get<ApiEnvelope<{ processingStatus: string; processingError: string | null }>>(
      `/posts/${encodeURIComponent(postId)}/processing`,
      { timeout: 15_000, headers: { "Cache-Control": "no-store" } }
    );
    if (status.data.data.processingStatus === "READY") {
      const post = await apiClient.get<ApiEnvelope<Post>>(`/posts/${encodeURIComponent(postId)}`);
      return post.data.data;
    }
    if (status.data.data.processingStatus === "FAILED") {
      throw new PostProcessingError(postId, status.data.data.processingError || "Media processing failed. Retry when ready.");
    }
    lastProcessingStatus = status.data.data.processingStatus;
    if (lastProcessingStatus === "UPLOADING" && Date.now() - initialTime >= QUEUE_START_TIMEOUT_MS) {
      throw new PostProcessingTimeoutError(postId, lastProcessingStatus);
    }
    await new Promise((resolve) => window.setTimeout(resolve, Math.min(delayMs, deadline - Date.now())));
    delayMs = Math.min(15_000, delayMs * 2);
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
      media: File;
      title?: string;
      caption: string;
      copyrightConfirmed: true;
      crop?: CropInstruction;
    },
    onProgress?: (progress: number) => void
  ): Promise<Post> {
    const mediaType = input.media.type.startsWith("image/") ? "image" : "video";
    const uploaded = await uploadMediaToCloudinary(
      input.media,
      mediaType === "image" ? "post-image" : "post-video",
      onProgress
    );

    const response = await apiClient.post<ApiEnvelope<Post>>(
      "/posts",
      {
        ...uploaded,
        mediaType,
        title: input.title,
        caption: input.caption,
        copyrightConfirmed: input.copyrightConfirmed,
        crop: input.crop,
      }
    );
    return waitForPost(response.data.data.id);
  },

  async retryProcessing(postId: string): Promise<Post> {
    await apiClient.post(`/posts/${encodeURIComponent(postId)}/retry`);
    return waitForPost(postId);
  },

  async checkProcessing(postId: string): Promise<Post> {
    return waitForPost(postId);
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
