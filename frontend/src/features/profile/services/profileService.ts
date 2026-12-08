import { apiClient } from "../../../services/apiClient";
import { uploadMediaToCloudinary } from "../../../services/cloudinaryUpload";
import type {
  ProfileUserRow,
  PublicUserProfile,
  UserProfile,
} from "../types/profile";
import type { Post } from "../../posts/posts.api";

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

export const profileService = {
  async getProfile(): Promise<UserProfile> {
    const response = await apiClient.get<ApiEnvelope<UserProfile>>("/users/profile");
    return response.data.data;
  },
  async updateProfile(input: { fullName: string; username: string; bio: string }): Promise<UserProfile> {
    const response = await apiClient.put<ApiEnvelope<UserProfile>>("/users/profile", input);
    return response.data.data;
  },
  async updateRoles(
    roles: ("fan" | "creator")[],
    contentPolicyConfirmed = false
  ): Promise<UserProfile> {
    const response = await apiClient.patch<ApiEnvelope<UserProfile>>("/users/roles", {
      roles,
      contentPolicyConfirmed,
    });
    return response.data.data;
  },
  async uploadPhoto(file: File): Promise<UserProfile> {
    const uploaded = await uploadMediaToCloudinary(file, "profile-photo");
    const response = await apiClient.post<ApiEnvelope<UserProfile>>(
      "/users/profile/photo",
      uploaded
    );
    return response.data.data;
  },
  async getPublicProfile(userId: string): Promise<PublicUserProfile> {
    const response = await apiClient.get<ApiEnvelope<PublicUserProfile>>(
      `/users/${encodeURIComponent(userId)}/profile`
    );
    return response.data.data;
  },
  async getUserPosts(userId: string): Promise<Post[]> {
    const response = await apiClient.get<ApiEnvelope<Post[]>>(
      `/users/${encodeURIComponent(userId)}/posts`
    );
    return response.data.data;
  },
  async follow(userId: string): Promise<{ isFollowing: true }> {
    const response = await apiClient.post<ApiEnvelope<{ isFollowing: true }>>(
      `/users/${encodeURIComponent(userId)}/follow`
    );
    return response.data.data;
  },
  async unfollow(userId: string): Promise<{ isFollowing: false }> {
    const response = await apiClient.delete<ApiEnvelope<{ isFollowing: false }>>(
      `/users/${encodeURIComponent(userId)}/follow`
    );
    return response.data.data;
  },
  async getFollowStatus(userId: string): Promise<{ isFollowing: boolean }> {
    const response = await apiClient.get<ApiEnvelope<{ isFollowing: boolean }>>(
      `/users/${encodeURIComponent(userId)}/follow-status`
    );
    return response.data.data;
  },
  async getFollowers(userId: string): Promise<ProfileUserRow[]> {
    const response = await apiClient.get<ApiEnvelope<ProfileUserRow[]>>(
      `/users/${encodeURIComponent(userId)}/followers`
    );
    return response.data.data;
  },
  async getFollowing(userId: string): Promise<ProfileUserRow[]> {
    const response = await apiClient.get<ApiEnvelope<ProfileUserRow[]>>(
      `/users/${encodeURIComponent(userId)}/following`
    );
    return response.data.data;
  },
};

export const hasRole = (profile: Pick<UserProfile, "roles">, role: "fan" | "creator") =>
  profile.roles.includes(role);
