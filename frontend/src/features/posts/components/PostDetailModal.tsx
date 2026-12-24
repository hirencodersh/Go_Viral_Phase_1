import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Trash2, X } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { postsApi, type Post } from "../posts.api";
import { PostStaticActions } from "./PostStaticActions";
import { PostCreditSummary } from "./PostCreditSummary";
import { PostImageCarousel } from "./PostImageCarousel";
import { PostMediaProcessing } from "./PostMediaProcessing";
import { EditPostModal } from "./EditPostModal";
import { VideoPlayer } from "./VideoPlayer";
import { useBodyScrollLock } from "../../../hooks/useBodyScrollLock";

const CAPTION_PREVIEW_LENGTH = 240;

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
  onDeleted: (postId: string) => void;
}

export function PostDetailModal({ post, onClose, onUpdated, onDeleted }: Props) {
  useBodyScrollLock();
  const { user } = useAuth();
  const canManagePost = user?.id === post.author.id;
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const hasLongCaption = post.caption.length > CAPTION_PREVIEW_LENGTH;
  const previewingTrim = post.mediaType === "video" && post.status === "processing" && Boolean(post.originalMediaUrl) && (post.videoTrimEnd ?? 0) > (post.videoTrimStart ?? 0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (isDeleteConfirmOpen) {
        if (!isDeleting) setIsDeleteConfirmOpen(false);
        return;
      }
      if (!isEditOpen) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDeleteConfirmOpen, isDeleting, isEditOpen, onClose]);

  const handleDelete = async () => {
    setActionError(null);
    setIsDeleting(true);
    try {
      await postsApi.deletePost(post.id);
      onDeleted(post.id);
      onClose();
    } catch (error) {
      setActionError(getApiErrorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdited = (updatedPost: Post) => {
    onUpdated(updatedPost);
    setIsEditOpen(false);
    onClose();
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
          <Link className="post-detail-author" to={`/profile/${post.author.id}`} onClick={onClose}>
            <span className="post-author-avatar">
              {post.author.profilePhoto ? (
                <img src={post.author.profilePhoto} alt="" />
              ) : (
                post.author.fullName.charAt(0).toUpperCase()
              )}
            </span>
            <span>
              <strong id="post-detail-title">{post.author.fullName}</strong>
              <small>@{post.author.username}</small>
            </span>
          </Link>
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
            <button type="button" className="icon-button" aria-label="Close post" onClick={onClose}>
              <X aria-hidden="true" />
            </button>
          </div>
        </header>
        <div
          className={`post-detail-media${
            post.mediaType === "video"
              ? " post-detail-media-video"
              : ""
          }`}
        >
          {post.mediaType === "video" ? (
            post.status === "processing" && !previewingTrim ? (
              <PostMediaProcessing aspectRatio={3 / 4} />
            ) : (
              <VideoPlayer
                postId={post.id}
                trackWatch={post.status === "active" && Boolean(user) && !canManagePost}
                onCreditsUpdated={(engagementCredits) => {
                  if (engagementCredits !== post.engagementCredits) {
                    onUpdated({ ...post, engagementCredits });
                  }
                }}
                onWatchMilestonesUpdated={(awardedCredits) => {
                  const watch15Earned = awardedCredits.includes("watch15");
                  const watch30Earned = awardedCredits.includes("watch30");
                  if (
                    watch15Earned !== post.watch15Earned ||
                    watch30Earned !== post.watch30Earned
                  ) {
                    onUpdated({ ...post, watch15Earned, watch30Earned });
                  }
                }}
                key={`${post.mediaUrl}:${post.posterUrl ?? ""}:${previewingTrim ? post.videoTrimStart : "processed"}`}
                src={previewingTrim ? post.originalMediaUrl! : post.mediaUrl}
                poster={post.posterUrl || post.profileGridUrl}
                aspectRatio={post.aspectRatio}
                fixedAspectRatio={3 / 4}
                className="post-detail-video-player"
                trimStart={post.videoTrimStart}
                trimEnd={post.videoTrimEnd}
                trimSource={previewingTrim}
                soundEnabled={post.videoSoundEnabled !== false}
              />
            )
          ) : (
            <PostImageCarousel post={post} />
          )}
        </div>
        <div className="post-engagement-footer post-engagement-footer-detail">
          <PostStaticActions />
          <PostCreditSummary post={post} />
        </div>
        {post.caption && (
          <>
            <p className="post-detail-caption">
              {hasLongCaption && !captionExpanded
                ? `${post.caption.slice(0, CAPTION_PREVIEW_LENGTH).trimEnd()}…`
                : post.caption}
            </p>
            {hasLongCaption && (
              <button
                className="post-caption-toggle"
                type="button"
                aria-expanded={captionExpanded}
                onClick={() => setCaptionExpanded((expanded) => !expanded)}
              >
                {captionExpanded ? "Read less" : "Read more"}
              </button>
            )}
          </>
        )}
        {post.hashtags?.length > 0 && (
          <p className="post-card-hashtags">
            {post.hashtags.map((tag) => `#${tag}`).join(" ")}
          </p>
        )}
      </section>
      {isEditOpen && (
        <EditPostModal key={post.id} post={post} onClose={() => setIsEditOpen(false)} onUpdated={handleEdited} />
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
