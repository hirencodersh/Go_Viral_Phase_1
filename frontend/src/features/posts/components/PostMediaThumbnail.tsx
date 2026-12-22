import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ImageOff, Play } from "lucide-react";
import type { Post } from "../posts.api";
import { getVideoFrameFallbackUrl, getVideoPosterUrl } from "../postMedia";

interface Props {
  post: Post;
}

/**
 * Renders a consistent thumbnail for image and video posts in profile grids,
 * deriving a Cloudinary poster for videos with a muted metadata-frame fallback.
 */
export function PostMediaThumbnail({ post }: Props) {
  const [posterFailed, setPosterFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const didSwipe = useRef(false);
  const imageItems = post.mediaType === "image" && post.mediaItems?.length
    ? post.mediaItems
    : [{ mediaUrl: post.mediaUrl }];

  const handlePointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (event.pointerType !== "touch" || imageItems.length < 2) return;
    pointerStart.current = { x: event.clientX, y: event.clientY };
    didSwipe.current = false;
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!pointerStart.current) return;
    const deltaX = event.clientX - pointerStart.current.x;
    const deltaY = event.clientY - pointerStart.current.y;
    pointerStart.current = null;
    if (Math.abs(deltaX) < 35 || Math.abs(deltaX) < Math.abs(deltaY) * 1.2) return;
    didSwipe.current = true;
    setActiveIndex((current) => Math.max(0, Math.min(imageItems.length - 1, current + (deltaX < 0 ? 1 : -1))));
  };

  if (post.mediaType === "video") {
    // The 3:4 poster is the canonical video cover used in profile and feed.
    const posterUrl = posterFailed ? undefined : (post.posterUrl || post.profileGridUrl || getVideoPosterUrl(post.mediaUrl));

    return (
      <>
        {posterUrl ? (
          <img
            className="profile-post-video-poster"
            src={posterUrl}
            alt={post.caption ? `Video: ${post.caption}` : "Video post thumbnail"}
            loading="lazy"
            onError={() => setPosterFailed(true)}
          />
        ) : !videoFailed ? (
          <video
            className="profile-post-video-poster"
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

  const activeItem = imageItems[activeIndex] ?? imageItems[0];
  return (
    <span
      className="profile-post-image-carousel"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => { pointerStart.current = null; }}
      onClickCapture={(event) => {
        if (!didSwipe.current) return;
        event.preventDefault();
        event.stopPropagation();
        didSwipe.current = false;
      }}
    >
      <img
        src={activeIndex === 0 ? (post.profileGridUrl || activeItem.mediaUrl) : activeItem.mediaUrl}
        alt={post.caption || `Post image ${activeIndex + 1}`}
        loading="lazy"
        onError={() => setImageFailed(true)}
      />
      {imageItems.length > 1 && (
        <>
          <span className="profile-post-carousel-count" aria-live="polite">
            {activeIndex + 1} / {imageItems.length}
          </span>
          <span className="profile-post-carousel-dots" aria-hidden="true">
            {imageItems.map((item, index) => (
              <span
                key={`${item.mediaUrl}-${index}`}
                className={index === activeIndex ? "active" : ""}
              />
            ))}
          </span>
        </>
      )}
    </span>
  );
}
