import type { Post } from "../posts.api";
import { VideoPlayer } from "./VideoPlayer";
import { PostHeatButton } from "./PostHeatButton";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
}

export function PostDetailModal({ post, onClose, onUpdated }: Props) {
  return (
    <div className="create-post-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="create-post-modal post-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-detail-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="create-post-header">
          <div>
            <span className="eyebrow">@{post.author.username}</span>
            <h2 id="post-detail-title">Post details</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close post" onClick={onClose}>×</button>
        </header>
        <div className="create-post-preview">
          {post.mediaType === "video" ? (
            <VideoPlayer src={post.mediaUrl} />
          ) : (
            <img src={post.mediaUrl} alt="Post media" />
          )}
        </div>
        {post.caption && <p className="post-detail-caption">{post.caption}</p>}
        {post.hashtags?.length > 0 && (
          <p className="post-card-hashtags">
            {post.hashtags.map((tag) => `#${tag}`).join(" ")}
          </p>
        )}
        <PostHeatButton post={post} onUpdated={onUpdated} />
      </section>
    </div>
  );
}
