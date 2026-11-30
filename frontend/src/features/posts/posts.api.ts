import { apiClient } from "../../services/apiClient";
import { uploadMediaToCloudinary } from "../../services/cloudinaryUpload";

export interface PostAuthor {
  id: string;
  username: string;
  fullName: string;
  profilePhoto: string;
}

export interface Post {
  id: string;
  title: string;
  caption: string;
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
    input: { media: File; title: string; caption: string },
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
      }
    );
    return response.data.data;
  },
};
