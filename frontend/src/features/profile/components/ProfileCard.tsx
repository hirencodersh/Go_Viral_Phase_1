import { Flame } from "lucide-react";
import { formatCount } from "../../../utils/formatCount";
import type { UserProfile } from "../types/profile";
import { ProfilePhotoUpload } from "./ProfilePhotoUpload";

interface Props {
  profile: UserProfile;
  photoBusy: boolean;
  onUpload: (file: File) => Promise<string | null>;
  onEdit: () => void;
  onLogout: () => void;
  logoutBusy: boolean;
  postCount: number;
  followersCount: number;
  followingCount: number;
  heat: number;
  firesGiven: number;
  statsLoading?: boolean;
  onFollowers: () => void;
  onFollowing: () => void;
}

export function ProfileCard({
  profile,
  photoBusy,
  onUpload,
  onEdit,
  onLogout,
  logoutBusy,
  postCount,
  followersCount,
  followingCount,
  heat,
  firesGiven,
  statsLoading = false,
  onFollowers,
  onFollowing,
}: Props) {
  const activeRole = profile.roles.includes("creator") ? "Creator" : "Fan";
  const isCreator = profile.roles.includes("creator");

  return (
    <section className="profile-card profile-information" aria-labelledby="profile-information-title">
      <div className="profile-mobile-summary">
        <div className="profile-photo-column">
          <ProfilePhotoUpload
            profilePhoto={profile.profilePhoto}
            username={profile.username}
            busy={photoBusy}
            onUpload={onUpload}
          />
        </div>
        <div className="profile-details">
          <span className="eyebrow">Profile</span>
          <h1 id="profile-information-title" title={profile.fullName}>{profile.fullName}</h1>
          <p className="profile-username">@{profile.username}</p>
          <p className="profile-email">{profile.email}</p>
        <p className="profile-bio" title={profile.bio || "No bio added yet."}>{profile.bio || "No bio added yet."}</p>
        <div className="profile-stats profile-stats-inline">
          <div><strong>{statsLoading ? "…" : formatCount(postCount)}</strong><span>Posts</span></div>
          <button type="button" onClick={onFollowers}>
            <strong>{statsLoading ? "…" : formatCount(followersCount)}</strong><span>Followers</span>
          </button>
          <button type="button" onClick={onFollowing}>
            <strong>{statsLoading ? "…" : formatCount(followingCount)}</strong><span>Following</span>
          </button>
          {isCreator && (
            <div>
              <strong>{statsLoading ? "…" : formatCount(heat)}</strong>
              <span><Flame className="profile-stats-heat-icon" aria-hidden="true" />Heat</span>
            </div>
          )}
          {profile.roles.includes("fan") && (
            <div>
              <strong>{statsLoading ? "…" : formatCount(firesGiven)}</strong>
              <span><Flame className="profile-stats-heat-icon" aria-hidden="true" />Fires Given</span>
            </div>
          )}
        </div>
        <div className="profile-role-pills" aria-label="Selected account type">
          <span>{activeRole}</span>
        </div>
        <div className="profile-actions">
          <button type="button" className="button button-primary" onClick={onEdit}>Edit profile</button>
          <button type="button" className="button button-secondary" onClick={onLogout} disabled={logoutBusy}>
            {logoutBusy ? "Logging out…" : "Logout"}
          </button>
        </div>
      </div>
      </div>
    </section>
  );
}
