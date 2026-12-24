import { Flame, MessageCircle, Repeat2, Send } from "lucide-react";

const actions = [
  { label: "Fire", Icon: Flame },
  { label: "Comment", Icon: MessageCircle },
  { label: "Repost", Icon: Repeat2 },
  { label: "Share", Icon: Send },
] as const;

/** Visual action row only. The existing Fire control below remains functional. */
export function PostStaticActions() {
  return (
    <div className="post-static-actions" aria-label="Post actions">
      {actions.map(({ label, Icon }) => (
        <button
          key={label}
          type="button"
          className="post-static-action"
          aria-label={`${label} (display only)`}
          aria-disabled="true"
          title={label}
        >
          <Icon aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
