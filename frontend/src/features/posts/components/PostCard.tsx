import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { EditPostModal } from "./EditPostModal";
import { postsApi } from "../posts.api";
import type { Post } from "../posts.api";
import { FollowButton } from "../../profile/components/FollowButton";
import { PostDetailModal } from "./PostDetailModal";
import { PostTimestamp } from "./PostTimestamp";
import { VideoPlayer } from "./VideoPlayer";
import { PostStaticActions } from "./PostStaticActions";
import { PostCreditSummary } from "./PostCreditSummary";
import { PostImageCarousel } from "./PostImageCarousel";
import { PostMediaProcessing } from "./PostMediaProcessing";

interface Props {
  post: Post;
  onUpdated: (post: Post) => void;
  onDeleted: (postId: string) => void;
}

const CAPTION_PREVIEW_LENGTH = 240;

export function PostCard({ post, onUpdated, onDeleted }: Props) {
  const { user } = useAuth();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const hasLongCaption = post.caption.length > CAPTION_PREVIEW_LENGTH;
  const canManagePost = user?.id === post.author.id;
  const previewingTrim = post.mediaType === "video" && post.status === "processing" && Boolean(post.originalMediaUrl) && (post.videoTrimEnd ?? 0) > (post.videoTrimStart ?? 0);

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
        <Link
          className="post-author-avatar-link"
          to={`/profile/${post.author.id}`}
          aria-label={`View ${post.author.fullName}'s profile`}
        >
          <span className="post-author-avatar">
            {post.author.profilePhoto ? (
              <img src={post.author.profilePhoto} alt="" />
            ) : (
              post.author.fullName.charAt(0).toUpperCase()
            )}
          </span>
        </Link>
        <Link className="post-author-details" to={`/profile/${post.author.id}`}>
          <strong>{post.author.fullName}</strong>
          <span>@{post.author.username}</span>
        </Link>
        {!canManagePost && (
          <FollowButton
            userId={post.author.id}
            roles={post.author.roles || ["fan"]}
            compact
          />
        )}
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
              <Pencil aria-hidden="true" />
            </button>
            <button
              className="icon-button post-card-action"
              type="button"
              aria-label="Delete post"
              title="Delete post"
              onClick={() => setIsDeleteConfirmOpen(true)}
              disabled={isDeleting}
            >
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      <div
        className={`post-card-media${
          post.mediaType === "video" ? " post-card-media-video" : ""
        }`}
      >
        {post.mediaType === "video" ? (
          post.status === "processing" && !previewingTrim ? (
            <PostMediaProcessing aspectRatio={post.aspectRatio} />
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
              poster={post.posterUrl}
              aspectRatio={post.aspectRatio}
              className="post-card-video"
              fluid={false}
              paused={detailOpen}
              trimStart={post.videoTrimStart}
              trimEnd={post.videoTrimEnd}
              trimSource={previewingTrim}
              soundEnabled={post.videoSoundEnabled !== false}
            />
          )
        ) : (
          <PostImageCarousel post={post} onOpen={() => setDetailOpen(true)} />
        )}
      </div>
      <div className="post-engagement-footer">
        <div className="post-engagement-left">
          <PostStaticActions />
          {(post.caption || post.hashtags?.length > 0) && (
            <div className="post-card-content">
              {post.caption ? (
                <>
                  <p className="post-card-caption">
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
              ) : null}
              {post.hashtags?.length > 0 && (
                <p className="post-card-hashtags">
                  {post.hashtags.map((tag) => `#${tag}`).join(" ")}
                </p>
              )}
            </div>
          )}
          <div className="post-card-footer-meta">
            <PostTimestamp createdAt={post.createdAt} />
            <button
              className="post-details-trigger"
              type="button"
              onClick={() => setDetailOpen(true)}
            >
              View post details
            </button>
          </div>
        </div>
        <PostCreditSummary post={post} />
      </div>
      {isEditOpen && (
        <EditPostModal
          key={post.id}
          post={post}
          onClose={() => setIsEditOpen(false)}
          onUpdated={onUpdated}
        />
      )}
      {detailOpen && (
        <PostDetailModal
          key={post.id}
          post={post}
          onClose={() => setDetailOpen(false)}
          onUpdated={onUpdated}
          onDeleted={onDeleted}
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
              Delete this post? This can't be undone.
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
