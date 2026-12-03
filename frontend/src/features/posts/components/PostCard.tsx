import { useState } from "react";
import { FiEdit2, FiTrash2 } from "react-icons/fi";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { EditPostModal } from "./EditPostModal";
import { postsApi } from "../posts.api";
import type { Post } from "../posts.api";

interface Props {
  post: Post;
  onUpdated: (post: Post) => void;
  onDeleted: (postId: string) => void;
}

export function PostCard({ post, onUpdated, onDeleted }: Props) {
  const { user } = useAuth();
  const publishedAt = new Date(post.createdAt);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const canManagePost = user?.id === post.author.id;

  const handleDelete = async () => {
    if (!window.confirm("Delete this post? This cannot be undone.")) return;

    setActionError(null);
    setIsDeleting(true);
    try {
      await postsApi.deletePost(post.id);
      onDeleted(post.id);
    } catch (error) {
      setActionError(getApiErrorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <article className="post-card">
      <header className="post-card-header">
        <div className="post-author-avatar">
          {post.author.profilePhoto ? (
            <img src={post.author.profilePhoto} alt="" />
          ) : (
            post.author.fullName.charAt(0).toUpperCase()
          )}
        </div>
        <div className="post-author-details">
          <strong>{post.author.fullName}</strong>
          <span>@{post.author.username}</span>
        </div>
        <time dateTime={post.createdAt}>
          {Number.isNaN(publishedAt.getTime())
            ? ""
            : publishedAt.toLocaleDateString()}
        </time>
        {canManagePost && (
          <div className="post-card-actions">
            <button
              className="icon-button post-card-action"
              type="button"
              aria-label="Edit post"
              title="Edit post"
              onClick={() => setIsEditOpen(true)}
              disabled={isDeleting}
            >
              <FiEdit2 aria-hidden="true" />
            </button>
            <button
              className="icon-button post-card-action"
              type="button"
              aria-label="Delete post"
              title="Delete post"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              <FiTrash2 aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      <div className="post-card-media">
        {post.mediaType === "video" ? (
          <video src={post.mediaUrl} controls preload="metadata" playsInline />
        ) : (
          <img src={post.mediaUrl} alt={post.title} loading="lazy" />
        )}
      </div>

      <div className="post-card-content">
        <h2>{post.title}</h2>
        {actionError && (
          <div className="form-alert post-action-error" role="alert">
            {actionError}
          </div>
        )}
        {post.caption && <p title={post.caption}>{post.caption}</p>}
      </div>
      {isEditOpen && (
        <EditPostModal
          post={post}
          onClose={() => setIsEditOpen(false)}
          onUpdated={onUpdated}
        />
      )}
    </article>
  );
}
