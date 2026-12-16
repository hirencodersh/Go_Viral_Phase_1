import { useEffect, useState } from "react";
import { formatPostTimestamp } from "../postTimestamp";

interface Props {
  createdAt: string;
}

export function PostTimestamp({ createdAt }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const timestamp = formatPostTimestamp(createdAt, now);
  if (!timestamp) return null;

  return (
    <time className="post-card-date" dateTime={createdAt}>
      {timestamp}
    </time>
  );
}
