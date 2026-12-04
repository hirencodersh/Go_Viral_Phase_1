import { useState } from "react";
import { Flame } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { postsApi } from "../posts.api";
import type { Post } from "../posts.api";

interface Props {
  post: Post;
  onUpdated: (post: Post) => void;
}

export function PostHeatButton({ post, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleHeat = async () => {
    setBusy(true);
    setError(null);
    try {
      const engagement = await postsApi.setPostLike(post.id, !post.isLiked);
      onUpdated({ ...post, ...engagement });
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="post-heat-action">
      <button
        className={`post-heat-button${post.isLiked ? " post-heat-button-active" : ""}`}
        type="button"
        aria-pressed={post.isLiked}
        aria-label={`${post.isLiked ? "Remove Heat from" : "Add Heat to"} post. ${post.engagementCredits} Heat`}
        onClick={toggleHeat}
        disabled={busy}
      >
        <Flame aria-hidden="true" />
        {post.engagementCredits} Heat
      </button>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}
