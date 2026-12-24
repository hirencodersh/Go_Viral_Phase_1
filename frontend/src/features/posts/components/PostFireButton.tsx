import { useState } from "react";
import { Flame } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { postsApi } from "../posts.api";
import type { Post } from "../posts.api";
import { formatCount } from "../../../utils/formatCount";

interface Props {
  post: Post;
  onUpdated: (post: Post) => void;
}

export function PostFireButton({ post, onUpdated }: Props) {
  const { user } = useAuth();
  const isOwnPost = user?.id === post.author.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = formatCount(post.engagementCredits);

  const fire = async () => {
    if (busy || post.isFired || isOwnPost) return;
    setBusy(true);
    setError(null);
    try {
      const result = await postsApi.firePost(post.id);
      onUpdated({
        ...post,
        isFired: result.isFired,
        engagementCredits: result.engagementCredits,
      });
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="post-fire-action">
      <button
        className={`post-fire-button${post.isFired ? " post-fire-button-active" : ""}`}
        type="button"
        aria-pressed={post.isFired}
        aria-busy={busy}
        aria-label={`${post.isFired ? "Fired" : "Fire this post"}. ${count} Engagement Credits`}
        onClick={() => void fire()}
        disabled={busy || post.isFired || isOwnPost}
        title={isOwnPost ? "You can’t Fire your own post" : undefined}
      >
        <Flame aria-hidden="true" />
        <span>{busy ? "Firing…" : post.isFired ? "Fired" : "Fire"}</span>
      </button>
      <span className="post-engagement-credit-count" aria-live="polite">
        {count} Engagement Credits
      </span>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}
