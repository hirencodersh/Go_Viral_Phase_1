import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { getApiErrorMessage } from "../../auth/auth.api";
import { FollowButton } from "./FollowButton";
import { profileService } from "../services/profileService";
import type { ProfileUserRow } from "../types/profile";
import { useBodyScrollLock } from "../../../hooks/useBodyScrollLock";

interface Props {
  userId: string;
  currentUserId?: string;
  mode: "followers" | "following";
  onClose: () => void;
  onFollowChanged?: (userId: string, isFollowing: boolean, previousFollowing: boolean) => void;
}

export function FollowListModal({ userId, currentUserId, mode, onClose, onFollowChanged }: Props) {
  useBodyScrollLock();
  const location = useLocation();
  const [users, setUsers] = useState<ProfileUserRow[]>([]);
  const requestKey = `${mode}:${userId}`;
  const [resolvedKey, setResolvedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = resolvedKey !== requestKey;

  useEffect(() => {
    let active = true;
    const request = mode === "followers"
      ? profileService.getFollowers(userId)
      : profileService.getFollowing(userId);
    request
      .then((rows) => {
        if (!active) return;
        setError(null);
        setUsers(rows);
      })
      .catch((caught) => {
        if (active) setError(getApiErrorMessage(caught));
      })
      .finally(() => {
        if (active) setResolvedKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [mode, requestKey, userId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X aria-hidden="true" />
          </button>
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
                <Link
                  className="follow-list-person"
                  to={item.id === currentUserId ? "/profile" : `/profile/${item.id}`}
                  state={item.id === currentUserId ? undefined : { from: location.pathname }}
                  onClick={onClose}
                >
                  {item.profilePhoto ? (
                    <img src={item.profilePhoto} alt="" />
                  ) : (
                    <span>{item.fullName.charAt(0).toUpperCase()}</span>
                  )}
                  <div>
                    <strong title={item.fullName}>{item.fullName}</strong>
                    <small title={`@${item.username}`}>@{item.username}</small>
                  </div>
                </Link>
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
