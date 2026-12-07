import { useEffect, useRef, useState } from "react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { profileService } from "../services/profileService";
import type { UserRole } from "../types/profile";

interface Props {
  userId: string;
  roles: UserRole[];
  isFollowing: boolean;
  onChanged?: (isFollowing: boolean, previousFollowing: boolean) => void;
  compact?: boolean;
}

export function FollowButton({
  userId,
  roles,
  isFollowing,
  onChanged,
  compact = false,
}: Props) {
  const { user } = useAuth();
  const isSelf = user?.id === userId;
  const [following, setFollowing] = useState(isFollowing && !isSelf);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actionVersion = useRef(0);
  const latestIsFollowing = useRef(isFollowing);
  const canFollow = roles.includes("creator");

  useEffect(() => {
    latestIsFollowing.current = isFollowing;
  }, [isFollowing]);

  useEffect(() => {
    actionVersion.current += 1;
    setFollowing(isSelf ? false : latestIsFollowing.current);
    setError(null);
    if (!canFollow || isSelf) return;

    const version = actionVersion.current;
    let active = true;
    profileService.getFollowStatus(userId)
      .then((result) => {
        if (active && actionVersion.current === version) {
          setFollowing(result.isFollowing);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [canFollow, isSelf, userId]);

  const toggle = async () => {
    if (busy || !canFollow || isSelf) return;
    actionVersion.current += 1;
    const previous = following;
    setError(null);
    setFollowing(!previous);
    onChanged?.(!previous, previous);
    setBusy(true);
    try {
      const result = previous
        ? await profileService.unfollow(userId)
        : await profileService.follow(userId);
      setFollowing(result.isFollowing);
    } catch (caught) {
      setFollowing(previous);
      onChanged?.(previous, !previous);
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
        disabled={busy || !canFollow || isSelf}
        aria-pressed={following}
        title={isSelf ? "You can't follow yourself" : !canFollow ? "Fan accounts cannot be followed" : undefined}
      >
        {following ? "Following" : "Follow"}
      </button>
      {error && <span className="follow-button-error" role="alert">{error}</span>}
    </span>
  );
}
