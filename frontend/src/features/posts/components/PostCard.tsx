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
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const canManagePost = user?.id === post.author.id;

  const handleDelete = async () => {
    setActionError(null);
    setIsDeleting(true);
    try {
      await postsApi.deletePost(post.id);
      setIsDeleteConfirmOpen(false);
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
              onClick={() => setIsDeleteConfirmOpen(true)}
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
        {post.caption && <p title={post.caption}>{post.caption}</p>}
      </div>
      {isEditOpen && (
        <EditPostModal
          post={post}
          onClose={() => setIsEditOpen(false)}
          onUpdated={onUpdated}
        />
      )}
      {isDeleteConfirmOpen && (
        <div
          className="create-post-backdrop"
          role="presentation"
          onMouseDown={() => {
            if (!isDeleting) setIsDeleteConfirmOpen(false);
          }}
        >
          <section
            className="delete-post-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-post-title"
            aria-describedby="delete-post-description"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="delete-post-title">Delete post?</h2>
            <p id="delete-post-description">
              This will permanently delete this {post.mediaType} post. This
              action cannot be undone.
            </p>
            {actionError && (
              <div className="form-alert" role="alert">
                {actionError}
              </div>
            )}
            <div className="create-post-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                className="button button-danger"
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
              >
                {isDeleting ? "Deleting…" : "Delete post"}
              </button>
            </div>
          </section>
        </div>
      )}
    </article>
  );
}
