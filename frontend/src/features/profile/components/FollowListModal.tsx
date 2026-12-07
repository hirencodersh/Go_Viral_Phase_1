import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { FollowButton } from "./FollowButton";
import { profileService } from "../services/profileService";
import type { ProfileUserRow } from "../types/profile";

interface Props {
  userId: string;
  mode: "followers" | "following";
  onClose: () => void;
  onFollowChanged?: (userId: string, isFollowing: boolean, previousFollowing: boolean) => void;
}

export function FollowListModal({ userId, mode, onClose, onFollowChanged }: Props) {
  const [users, setUsers] = useState<ProfileUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const request = mode === "followers"
      ? profileService.getFollowers(userId)
      : profileService.getFollowing(userId);
    request
      .then(setUsers)
      .catch((caught) => setError(getApiErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, [mode, userId]);

  return (
    <div className="profile-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="profile-modal follow-list-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="follow-list-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="profile-modal-header">
          <h2 id="follow-list-title">
            {mode === "followers" ? "Followers" : "Following"}
          </h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button>
        </div>
        {loading && <p className="profile-list-status">Loading…</p>}
        {error && <div className="profile-notice profile-notice-error" role="alert">{error}</div>}
        {!loading && !error && users.length === 0 && (
          <p className="profile-list-status">
            {mode === "followers" ? "No followers yet." : "Not following anyone yet."}
          </p>
        )}
        {!loading && users.length > 0 && (
          <div className="follow-list">
            {users.map((item) => (
              <div className="follow-list-row" key={item.id}>
                <div className="follow-list-person">
                  {item.profilePhoto ? (
                    <img src={item.profilePhoto} alt="" />
                  ) : (
                    <span>{item.fullName.charAt(0).toUpperCase()}</span>
                  )}
                  <div>
                    <strong>{item.fullName}</strong>
                    <small>@{item.username}</small>
                  </div>
                </div>
                <FollowButton
                  userId={item.id}
                  roles={item.roles}
                  isFollowing={item.isFollowing}
                  onChanged={(isFollowing, previousFollowing) =>
                    onFollowChanged?.(item.id, isFollowing, previousFollowing)
                  }
                  compact
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
