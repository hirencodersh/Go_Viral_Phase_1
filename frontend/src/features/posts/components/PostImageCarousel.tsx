import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Post } from "../posts.api";

interface Props {
  post: Post;
  onOpen?: () => void;
}

export function PostImageCarousel({ post, onOpen }: Props) {
  const items = post.mediaItems?.length
    ? post.mediaItems
    : [{ mediaUrl: post.mediaUrl, aspectRatio: post.aspectRatio }];
  const [activeIndex, setActiveIndex] = useState(0);
  const activeItem = items[activeIndex] ?? items[0];

  const move = (direction: -1 | 1) => {
    setActiveIndex((current) => (current + direction + items.length) % items.length);
  };

  return (
    <div className="post-image-carousel">
      {onOpen ? (
        <button
          type="button"
          className="post-media-detail-button"
          onClick={onOpen}
          aria-label={`Open image ${activeIndex + 1} of ${items.length}`}
        >
          <img
            src={activeItem.mediaUrl}
            alt={post.caption || `Post image ${activeIndex + 1}`}
            loading="lazy"
            style={{ aspectRatio: activeItem.aspectRatio || undefined, objectFit: 'contain', objectPosition: 'center' }}
          />
        </button>
      ) : (
        <div className="post-carousel-detail-image">
          <img
            src={activeItem.mediaUrl}
            alt={post.caption || `Post image ${activeIndex + 1}`}
            loading="lazy"
            style={{ aspectRatio: activeItem.aspectRatio || undefined, objectFit: 'contain', objectPosition: 'center' }}
          />
        </div>
      )}
      {items.length > 1 && (
        <>
          <button className="post-carousel-arrow previous" type="button" onClick={() => move(-1)} aria-label="Previous image">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button className="post-carousel-arrow next" type="button" onClick={() => move(1)} aria-label="Next image">
            <ChevronRight aria-hidden="true" />
          </button>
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
