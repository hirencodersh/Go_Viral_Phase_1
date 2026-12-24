import { apiClient } from "../../services/apiClient";
import { uploadMediaToCloudinary } from "../../services/cloudinaryUpload";
import { dispatchPostUpdated } from "./postEvents";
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
  crop?: CropInstruction;
  /** Signed URL of the owner's original upload; only returned to the post owner. */
  originalMediaUrl?: string;
}

export interface Post {
  id: string;
  title: string;
  caption: string;
  hashtags: string[];
  engagementCredits: number;
  isFired: boolean;
  watch15Earned?: boolean;
  watch30Earned?: boolean;
  mediaUrl: string;
  mediaType: "image" | "video";
  mediaItems?: PostMediaItem[];
  profileGridUrl?: string;
  posterUrl?: string;
  /** Signed URL of the owner's original upload; only returned to the post owner. */
  originalMediaUrl?: string;
  hasCustomVideoCover?: boolean;
  crop?: CropInstruction;
  videoTrimStart?: number;
  videoTrimEnd?: number;
  videoCoverTime?: number;
  videoSoundEnabled?: boolean;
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

const activeProcessingWatchers = new Map<string, number>();

function watchPostProcessing(postId: string): void {
  if (typeof window === "undefined") return;
  const previousTimer = activeProcessingWatchers.get(postId);
  if (previousTimer !== undefined) {
    window.clearTimeout(previousTimer);
    activeProcessingWatchers.delete(postId);
  }

  let attempts = 0;
  const maxAttempts = 60;

  const poll = async () => {
    attempts += 1;
    try {
      const status = await postsApi.getProcessingStatus(postId);
      if (status.status === "active" || status.processingStatus === "READY") {
        activeProcessingWatchers.delete(postId);
        const freshPost = await postsApi.getPost(postId);
        dispatchPostUpdated(freshPost);
        return;
      }
      if (status.processingStatus === "FAILED" || attempts >= maxAttempts) {
        activeProcessingWatchers.delete(postId);
        if (status.processingStatus === "FAILED") {
          try {
            const freshPost = await postsApi.getPost(postId);
            dispatchPostUpdated(freshPost);
          } catch {
            // Ignore refresh failures after a failed processing attempt.
          }
        }
        return;
      }
    } catch {
      if (attempts >= maxAttempts) {
        activeProcessingWatchers.delete(postId);
        return;
      }
    }

    const timer = window.setTimeout(() => {
      void poll();
    }, 2000);
    activeProcessingWatchers.set(postId, timer);
  };

  const initialTimer = window.setTimeout(() => {
    void poll();
  }, 2000);
  activeProcessingWatchers.set(postId, initialTimer);
}

function watchPendingPosts(posts: Post[]): void {
  posts.forEach((post) => {
    // The processing endpoint is owner-only. An original media URL is only
    // returned to the owner, so use it to avoid polling other users' posts.
    if (
      post.status === "processing" &&
      post.processingStatus !== "FAILED" &&
      post.originalMediaUrl
    ) {
      watchPostProcessing(post.id);
    }
  });
}

export const postsApi = {
  async getFeed(signal?: AbortSignal): Promise<Post[]> {
    const response = await apiClient.get<ApiEnvelope<Post[]>>("/posts", {
      signal,
    });
    const posts = response.data.data;
    watchPendingPosts(posts);
    return posts;
  },

  async getPost(postId: string, signal?: AbortSignal): Promise<Post> {
    const response = await apiClient.get<ApiEnvelope<Post>>(
      `/posts/${encodeURIComponent(postId)}`,
      { signal }
    );
    const post = response.data.data;
    watchPendingPosts([post]);
    return post;
  },

  async getProcessingStatus(
    postId: string,
    signal?: AbortSignal
  ): Promise<{ processingStatus: string; processingError: string | null; status: string }> {
    const response = await apiClient.get<
      ApiEnvelope<{ processingStatus: string; processingError: string | null; status: string }>
    >(`/posts/${encodeURIComponent(postId)}/processing`, { signal });
    return response.data.data;
  },

  async signalVideoWatch(
    postId: string,
    signal: "watching" | "stopped",
    playbackTime: number,
    playbackRate: number
  ): Promise<{
    isWatching: boolean;
    qualifyingSeconds: number;
    awardedCredits: Array<"watch15" | "watch30">;
    engagementCredits: number;
  }> {
    const response = await apiClient.post<ApiEnvelope<{
      isWatching: boolean;
      qualifyingSeconds: number;
      awardedCredits: Array<"watch15" | "watch30">;
      engagementCredits: number;
    }>>(`/posts/${encodeURIComponent(postId)}/watch`, {
      signal,
      playbackTime,
      playbackRate,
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
    const page = response.data.data;
    watchPendingPosts(page.posts);
    return page;
  },

  async createPost(
    input: {
      media: File | File[];
      title?: string;
      caption: string;
      copyrightConfirmed: true;
      crop?: CropInstruction;
      videoEdit?: { trimStart: number; trimEnd: number; coverTime: number; soundEnabled: boolean };
      videoCoverFile?: File;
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
    const uploadedCover = input.videoCoverFile
      ? await uploadMediaToCloudinary(normalizeUploadFilename(input.videoCoverFile), "post-image")
      : undefined;
    const uploaded = uploadedItems[0];

    const response = await apiClient.post<ApiEnvelope<Post | { post: Post; processingStatus?: string } | { id: string; processingStatus: string; status: string }>>(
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
        videoEdit: input.videoEdit,
        ...(uploadedCover ? { videoCoverImage: uploadedCover } : {}),
      }
    );
    const result = response.data.data;
    const post = "post" in result ? result.post : result;
    if (!("author" in post) || !post.author || !post.id) {
      throw new Error("The server accepted the upload but did not return the post details. Please refresh your profile.");
    }
    if (post.status === "processing" && post.processingStatus !== "FAILED") {
      watchPostProcessing(post.id);
    }
    return post;
  },

  async updatePost(
    postId: string,
    input: {
      caption: string;
      replacementVideo?: File;
      replacementImages?: File[];
      copyrightConfirmed?: true;
      crop?: CropInstruction | null;
      mediaCrops?: Array<CropInstruction | null>;
      videoEdit?: {
        trimStart: number;
        trimEnd: number;
        coverTime: number;
        soundEnabled: boolean;
      };
      videoCoverFile?: File;
      removeVideoCover?: boolean;
    },
    onProgress?: (progress: number) => void
  ): Promise<Post> {
    if (input.replacementVideo && getPostMediaType(input.replacementVideo) !== "video") {
      throw new Error("Choose an MP4 or MOV video to replace this post.");
    }
    if (input.replacementImages?.length) {
      if (input.replacementImages.length > 5) {
        throw new Error("A post can contain a maximum of 5 images.");
      }
      if (input.replacementImages.some((file) => getPostMediaType(file) !== "image")) {
        throw new Error("Choose supported JPG, PNG, or WebP images to replace this post.");
      }
    }
    if (input.videoCoverFile && getPostMediaType(input.videoCoverFile) !== "image") {
      throw new Error("Choose a JPG, PNG, or WebP cover image up to 10 MB.");
    }
    const replacementVideo = input.replacementVideo
      ? await uploadMediaToCloudinary(
          normalizeUploadFilename(input.replacementVideo),
          "post-video",
          onProgress
        )
      : undefined;
    const replacementImages = input.replacementImages?.length
      ? await (() => {
          const files = input.replacementImages!;
          const progress = files.map(() => 0);
          const totalBytes = files.reduce((total, file) => total + file.size, 0);
          return Promise.all(
            files.map((file, index) =>
              uploadMediaToCloudinary(
                normalizeUploadFilename(file),
                "post-image",
                (percent) => {
                  progress[index] = percent;
                  const uploadedBytes = files.reduce(
                    (total, current, itemIndex) =>
                      total + (current.size * progress[itemIndex]) / 100,
                    0
                  );
                  onProgress?.(totalBytes ? Math.round((uploadedBytes / totalBytes) * 100) : 0);
                }
              )
            )
          );
        })()
      : undefined;
    const uploadedCover = input.videoCoverFile
      ? await uploadMediaToCloudinary(
          normalizeUploadFilename(input.videoCoverFile),
          "post-image",
          onProgress
        )
      : undefined;
    const response = await apiClient.patch<ApiEnvelope<Post | { post: Post }>>(
      `/posts/${encodeURIComponent(postId)}`,
      {
        caption: input.caption,
        ...(replacementVideo ? { replacementVideo, copyrightConfirmed: input.copyrightConfirmed } : {}),
        ...(replacementImages?.length
          ? { replacementImages, copyrightConfirmed: input.copyrightConfirmed }
          : {}),
        ...(input.crop !== undefined ? { crop: input.crop } : {}),
        ...(input.mediaCrops !== undefined ? { mediaCrops: input.mediaCrops } : {}),
        ...(input.videoEdit ? { videoEdit: input.videoEdit } : {}),
        ...(uploadedCover ? { videoCoverImage: uploadedCover } : {}),
        ...(input.removeVideoCover ? { removeVideoCover: true } : {}),
      }
    );
    const result = response.data.data;
    const updatedPost = "post" in result ? result.post : result;
    dispatchPostUpdated(updatedPost);
    if (updatedPost.status === "processing" && updatedPost.processingStatus !== "FAILED") {
      watchPostProcessing(updatedPost.id);
    }
    return updatedPost;
  },

  async deletePost(postId: string): Promise<void> {
    await apiClient.delete(`/posts/${encodeURIComponent(postId)}`);
  },

  async firePost(postId: string): Promise<{
    isFired: true;
    alreadyFired: boolean;
    engagementCredits: number;
  }> {
    const response = await apiClient.post<ApiEnvelope<{
      isFired: true;
      alreadyFired: boolean;
      engagementCredits: number;
    }>>(`/posts/${encodeURIComponent(postId)}/fire`);
    return response.data.data;
  },
};
