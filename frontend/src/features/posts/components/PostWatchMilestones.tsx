import { Check, Clock3 } from "lucide-react";
import type { Post } from "../posts.api";

interface Props {
  post: Post;
}

export function PostWatchMilestones({ post }: Props) {
  if (post.mediaType !== "video" || !post.durationSeconds) return null;

  const milestones = [
    { seconds: 15, eligible: post.durationSeconds >= 15, earned: Boolean(post.watch15Earned) },
    { seconds: 30, eligible: post.durationSeconds >= 30, earned: Boolean(post.watch30Earned) },
  ].filter((milestone) => milestone.eligible);

  if (milestones.length === 0) return null;

  return (
    <div className="post-watch-milestones" aria-label="Video watch credit milestones">
      {milestones.map(({ seconds, earned }) => (
        <span
          key={seconds}
          className={`post-watch-milestone${earned ? " post-watch-milestone-earned" : ""}`}
          aria-label={`${seconds} second watch credit ${earned ? "earned" : "not earned"}`}
          title={`${seconds} second watch credit${earned ? " earned" : ""}`}
        >
          {!earned && <Clock3 aria-hidden="true" />}
          <span>{seconds}s</span>
          {earned && <Check aria-hidden="true" />}
        </span>
      ))}
    </div>
  );
}
