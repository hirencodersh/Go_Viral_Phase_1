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
      contentPolicyConfirmed: true;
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
        contentPolicyConfirmed: input.contentPolicyConfirmed,
      }
    );
    return response.data.data;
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
