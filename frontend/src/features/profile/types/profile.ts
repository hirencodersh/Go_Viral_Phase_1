export type UserRole = "fan" | "creator";

export interface UserProfile {
  _id: string;
  fullName: string;
  username: string;
  email: string;
  profilePhoto: string;
  bio: string;
  roles: UserRole[];
}

export interface PublicUserProfile {
  _id: string;
  fullName: string;
  username: string;
  profilePhoto: string;
  bio: string;
  roles: UserRole[];
  postCount: number;
  followersCount: number;
  followingCount: number;
  heat: number;
  firesGiven: number;
  isOwnProfile: boolean;
  isFollowing: boolean;
}

export interface ProfileUserRow {
  id: string;
  username: string;
  fullName: string;
  profilePhoto: string;
  roles: UserRole[];
  isFollowing: boolean;
}
