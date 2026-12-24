import { formatCount } from "../../../utils/formatCount";
import type { Post } from "../posts.api";
import { PostWatchMilestones } from "./PostWatchMilestones";

interface Props {
  post: Post;
}

export function PostCreditSummary({ post }: Props) {
  return (
    <div className="post-credit-panel" aria-label="Engagement Credits">
      <div className="post-credit-total">
        <span className="post-credit-label">Engagement Credits</span>
        <strong className="post-credit-value">{formatCount(post.engagementCredits)}</strong>
      </div>
      <PostWatchMilestones post={post} />
    </div>
  );
}
