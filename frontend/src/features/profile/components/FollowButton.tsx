import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { profileService } from "../services/profileService";
import type { UserRole } from "../types/profile";

interface Props {
  userId: string;
  roles: UserRole[];
  isFollowing: boolean;
  onChanged?: (isFollowing: boolean) => void;
  compact?: boolean;
}

export function FollowButton({
  userId,
  roles,
  isFollowing,
  onChanged,
  compact = false,
}: Props) {
  const [following, setFollowing] = useState(isFollowing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canFollow = roles.includes("creator");

  useEffect(() => {
    setFollowing(isFollowing);
    if (!canFollow) return;
    let active = true;
    profileService.getFollowStatus(userId)
      .then((result) => {
        if (active) {
          setFollowing(result.isFollowing);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [canFollow, isFollowing, onChanged, userId]);

  const toggle = async () => {
    if (busy || !canFollow) return;
    const previous = following;
    setError(null);
    setFollowing(!previous);
    onChanged?.(!previous);
    setBusy(true);
    try {
      const result = previous
        ? await profileService.unfollow(userId)
        : await profileService.follow(userId);
      setFollowing(result.isFollowing);
    } catch (caught) {
      setFollowing(previous);
      onChanged?.(previous);
      setError(getApiErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="follow-button-wrap">
      <button
        type="button"
        className={`button ${following ? "button-secondary" : "button-primary"} ${
          compact ? "button-compact" : ""
        }`}
        onClick={toggle}
        disabled={busy || !canFollow}
        title={!canFollow ? "Fan accounts cannot be followed" : undefined}
      >
        {busy ? "Updating…" : following ? "Following" : "Follow"}
      </button>
      {error && <span className="follow-button-error" role="alert">{error}</span>}
    </span>
  );
}
