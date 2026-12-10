import { useState } from "react";
import { ImageOff, Play } from "lucide-react";
import type { Post } from "../posts.api";
import { getVideoFrameFallbackUrl, getVideoPosterUrl } from "../postMedia";

interface Props {
  post: Post;
}

/**
 * Renders a consistent square thumbnail for image and video posts in profile grids,
 * deriving a Cloudinary poster for videos with a muted metadata-frame fallback.
 */
export function PostMediaThumbnail({ post }: Props) {
  const [posterFailed, setPosterFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  if (post.mediaType === "video") {
    const posterUrl = posterFailed ? undefined : (post.profileGridUrl || post.posterUrl || getVideoPosterUrl(post.mediaUrl));

    return (
      <>
        {posterUrl ? (
          <img
            src={posterUrl}
            alt={post.caption ? `Video: ${post.caption}` : "Video post thumbnail"}
            loading="lazy"
            onError={() => setPosterFailed(true)}
          />
        ) : !videoFailed ? (
          <video
            src={getVideoFrameFallbackUrl(post.mediaUrl)}
            muted
            playsInline
            preload="metadata"
            onError={() => setVideoFailed(true)}
          />
        ) : (
          <span className="profile-post-fallback" aria-hidden="true">
            <Play />
          </span>
        )}
        <span className="profile-post-video-badge" aria-hidden="true">
          <Play />
        </span>
      </>
    );
  }

  if (imageFailed) {
    return (
      <span className="profile-post-fallback" aria-label="Image unavailable">
        <ImageOff aria-hidden="true" />
      </span>
    );
  }

  return (
    <img
      src={post.profileGridUrl || post.mediaUrl}
      alt={post.caption || "Post media"}
      loading="lazy"
      onError={() => setImageFailed(true)}
    />
  );
}
