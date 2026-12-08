import { useEffect, useState } from "react";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const formatUnit = (count: number, unit: string): string =>
  `${count} ${unit}${count === 1 ? "" : "s"} ago`;

export const formatPostTimestamp = (createdAt: string, now = Date.now()): string => {
  const timestamp = new Date(createdAt).getTime();
  if (!Number.isFinite(timestamp)) return "";

  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < HOUR) {
    return formatUnit(Math.max(1, Math.floor(elapsed / MINUTE)), "minute");
  }
  if (elapsed < DAY) {
    return formatUnit(Math.floor(elapsed / HOUR), "hour");
  }
  if (elapsed <= WEEK) {
    return formatUnit(Math.floor(elapsed / DAY), "day");
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(timestamp));
};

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
