import type { Post } from "./posts.api";

export const POST_UPDATED_EVENT = "socially:post-updated";

export const dispatchPostUpdated = (post: Post): void => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<Post>(POST_UPDATED_EVENT, { detail: post })
  );
};

export const subscribePostUpdated = (
  handler: (post: Post) => void
): (() => void) => {
  if (typeof window === "undefined") return () => undefined;

  const listener = (event: Event) => {
    if (event instanceof CustomEvent && event.detail) {
      handler(event.detail as Post);
    }
  };
  window.addEventListener(POST_UPDATED_EVENT, listener);
  return () => window.removeEventListener(POST_UPDATED_EVENT, listener);
};
