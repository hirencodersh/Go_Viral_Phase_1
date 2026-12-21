import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Post } from "../posts.api";

interface Props {
  post: Post;
  onOpen?: () => void;
}

export function PostImageCarousel({ post, onOpen }: Props) {
  const items = post.mediaItems?.length
    ? post.mediaItems
    : [{
        mediaUrl: post.mediaUrl,
        profileGridUrl: post.profileGridUrl,
        aspectRatio: post.aspectRatio,
      }];
  const [activeIndex, setActiveIndex] = useState(0);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const didSwipe = useRef(false);
  const activeItem = items[activeIndex] ?? items[0];
  const activeImageUrl =
    activeIndex === 0
      ? onOpen
        ? activeItem.mediaUrl
        : activeItem.profileGridUrl || post.profileGridUrl || activeItem.mediaUrl
      : activeItem.mediaUrl;

  const move = (direction: -1 | 1) => {
    setActiveIndex((current) => Math.max(0, Math.min(items.length - 1, current + direction)));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch" || items.length < 2) return;
    if (!(event.target as HTMLElement).closest(".post-media-detail-button, .post-carousel-detail-image")) return;
    pointerStart.current = { x: event.clientX, y: event.clientY };
    didSwipe.current = false;
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointerStart.current) return;
    const deltaX = event.clientX - pointerStart.current.x;
    const deltaY = event.clientY - pointerStart.current.y;
    pointerStart.current = null;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) < Math.abs(deltaY) * 1.2) return;
    didSwipe.current = true;
    move(deltaX < 0 ? 1 : -1);
  };

  return (
    <div
      className="post-image-carousel"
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
      {onOpen ? (
        <button
          type="button"
          className="post-media-detail-button"
          onClick={onOpen}
          aria-label={`Open image ${activeIndex + 1} of ${items.length}`}
        >
          <img
            src={activeImageUrl}
            alt={post.caption || `Post image ${activeIndex + 1}`}
            loading="lazy"
            style={{ aspectRatio: activeItem.aspectRatio || undefined, objectFit: 'contain', objectPosition: 'center' }}
          />
        </button>
      ) : (
        <div className="post-carousel-detail-image">
          <img
            src={activeImageUrl}
            alt={post.caption || `Post image ${activeIndex + 1}`}
            loading="lazy"
            style={{ aspectRatio: activeItem.aspectRatio || undefined, objectFit: 'contain', objectPosition: 'center' }}
          />
        </div>
      )}
      {items.length > 1 && (
        <>
          {activeIndex > 0 && (
            <button className="post-carousel-arrow previous" type="button" onClick={() => move(-1)} aria-label="Previous image">
              <ChevronLeft aria-hidden="true" />
            </button>
          )}
          {activeIndex < items.length - 1 && (
            <button className="post-carousel-arrow next" type="button" onClick={() => move(1)} aria-label="Next image">
              <ChevronRight aria-hidden="true" />
            </button>
          )}
          <span className="post-carousel-count" aria-live="polite">{activeIndex + 1} / {items.length}</span>
          <div className="post-carousel-dots" role="group" aria-label="Choose post image">
            {items.map((item, index) => (
              <button
                key={`${item.mediaUrl}-${index}`}
                className={index === activeIndex ? "active" : ""}
                type="button"
                aria-label={`Show image ${index + 1}`}
                aria-pressed={index === activeIndex}
                onClick={() => setActiveIndex(index)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
