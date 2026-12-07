import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { postsApi, type Post } from "../posts.api";
import { VideoPlayer } from "./VideoPlayer";
import { PostHeatButton } from "./PostHeatButton";
import { EditPostModal } from "./EditPostModal";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
  onDeleted: (postId: string) => void;
}

export function PostDetailModal({ post, onClose, onUpdated, onDeleted }: Props) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManagePost = user?.id === post.author.id;
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleDelete = async () => {
    setActionError(null);
    setIsDeleting(true);
    try {
      await postsApi.deletePost(post.id);
      onDeleted(post.id);
      onClose();
      navigate("/profile");
    } catch (error) {
      setActionError(getApiErrorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdited = (updatedPost: Post) => {
    onUpdated(updatedPost);
    onClose();
    navigate("/profile");
  };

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
          <div className="post-detail-actions">
            {canManagePost && (
              <>
                <button type="button" className="icon-button" aria-label="Edit post" title="Edit post" onClick={() => setIsEditOpen(true)}>
                  <Pencil aria-hidden="true" />
                </button>
                <button type="button" className="icon-button" aria-label="Delete post" title="Delete post" onClick={() => setIsDeleteConfirmOpen(true)}>
                  <Trash2 aria-hidden="true" />
                </button>
              </>
            )}
            <button type="button" className="icon-button" aria-label="Close post" onClick={onClose}>×</button>
          </div>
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
      {isEditOpen && (
        <EditPostModal post={post} onClose={() => setIsEditOpen(false)} onUpdated={handleEdited} />
      )}
      {isDeleteConfirmOpen && (
        <div className="create-post-backdrop" role="presentation" onMouseDown={(event) => { event.stopPropagation(); if (!isDeleting) setIsDeleteConfirmOpen(false); }}>
          <section className="delete-post-dialog" role="alertdialog" aria-modal="true" aria-labelledby="detail-delete-title" onMouseDown={(event) => event.stopPropagation()}>
            <h2 id="detail-delete-title">Delete post?</h2>
            <p>This will permanently delete your post.</p>
            {actionError && <div className="form-alert" role="alert">{actionError}</div>}
            <div className="create-post-actions">
              <button className="button button-secondary" type="button" onClick={() => setIsDeleteConfirmOpen(false)} disabled={isDeleting}>Cancel</button>
              <button className="button button-danger" type="button" onClick={handleDelete} disabled={isDeleting}>{isDeleting ? "Deleting…" : "Delete post"}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
