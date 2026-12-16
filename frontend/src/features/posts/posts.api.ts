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
    return post;
  },

  async updatePost(
    postId: string,
    input: { caption: string; replacementVideo?: File; copyrightConfirmed?: true }
  ): Promise<Post> {
    if (input.replacementVideo && getPostMediaType(input.replacementVideo) !== "video") {
      throw new Error("Choose an MP4 or MOV video to replace this post.");
    }
    const replacementVideo = input.replacementVideo
      ? await uploadMediaToCloudinary(normalizeUploadFilename(input.replacementVideo), "post-video")
      : undefined;
    const response = await apiClient.patch<ApiEnvelope<Post | { post: Post }>>(
      `/posts/${encodeURIComponent(postId)}`,
      {
        caption: input.caption,
        ...(replacementVideo ? { replacementVideo, copyrightConfirmed: input.copyrightConfirmed } : {}),
      }
    );
    const result = response.data.data;
    return "post" in result ? result.post : result;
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
