import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { useFollowState } from "../FollowStateContext";
import { profileService } from "../services/profileService";
import type { UserRole } from "../types/profile";

interface Props {
  userId: string;
  roles: UserRole[];
  isFollowing?: boolean;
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
  const {
    followingByUserId,
    busyUserIds,
    ensureFollowing,
    setFollowing: updateFollowing,
    setBusy,
  } = useFollowState();
  const isSelf = user?.id === userId;
  const [error, setError] = useState<{ userId: string; message: string } | null>(null);
  const visibleError = error?.userId === userId ? error.message : null;
  const canFollow = roles.includes("creator");
  const following = !isSelf && (
    followingByUserId.get(userId) ?? isFollowing ?? false
  );
  const busy = busyUserIds.has(userId);

  useEffect(() => {
    if (!canFollow || isSelf) return;

    void ensureFollowing(userId, isFollowing)
      .catch(() => undefined);
  }, [canFollow, ensureFollowing, isFollowing, isSelf, userId]);

  const toggle = async () => {
    if (busy || !canFollow || isSelf) return;
    const previous = following;
    setError(null);
    updateFollowing(userId, !previous);
    setBusy(userId, true);
    onChanged?.(!previous, previous);
    try {
      const result = previous
        ? await profileService.unfollow(userId)
        : await profileService.follow(userId);
      updateFollowing(userId, result.isFollowing);
    } catch (caught) {
      updateFollowing(userId, previous);
      onChanged?.(previous, !previous);
      setError({ userId, message: getApiErrorMessage(caught) });
    } finally {
      setBusy(userId, false);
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
      {visibleError && <span className="follow-button-error" role="alert">{visibleError}</span>}
    </span>
  );
}
