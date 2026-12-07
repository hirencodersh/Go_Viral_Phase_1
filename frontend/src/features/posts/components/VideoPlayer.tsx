import { useEffect, useRef, useState } from "react";
import "video.js/dist/video-js.css";

type VideoJsPlayer = ReturnType<(typeof import("video.js"))["default"]>;

interface Props {
  src: string;
  sourceType?: string;
  className?: string;
  paused?: boolean;
  fluid?: boolean;
}

function getSourceType(src: string, sourceType?: string): string | undefined {
  if (sourceType?.startsWith("video/")) return sourceType;

  const path = src.split(/[?#]/, 1)[0].toLowerCase();
  if (path.endsWith(".mp4")) return "video/mp4";
  if (path.endsWith(".mov")) return "video/quicktime";
  return undefined;
}

export function VideoPlayer({
  src,
  sourceType,
  className,
  paused = false,
  fluid = true,
}: Props) {
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<VideoJsPlayer | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const videoElement = videoElementRef.current;
    if (!videoElement) return;

    const handleLoadStart = () => {
      setIsLoading(true);
      setHasError(false);
    };
    const handleCanPlay = () => setIsLoading(false);
    const handleError = () => {
      setIsLoading(false);
      setHasError(true);
    };

    let disposed = false;
    let player: VideoJsPlayer | null = null;
    const type = getSourceType(src, sourceType);

    void import("video.js")
      .then(({ default: createPlayer }) => {
        if (disposed) return;

        player = createPlayer(videoElement, {
          autoplay: false,
          controls: true,
          fluid,
          muted: false,
          playsinline: true,
          preload: "metadata",
          responsive: true,
          sources: [{ src, ...(type ? { type } : {}) }],
        });
        playerRef.current = player;
        player.on("loadstart", handleLoadStart);
        player.on("canplay", handleCanPlay);
        player.on("playing", handleCanPlay);
        player.on("error", handleError);
      })
      .catch(() => {
        if (disposed) return;
        setIsLoading(false);
        setHasError(true);
      });

    return () => {
      disposed = true;
      player?.off("loadstart", handleLoadStart);
      player?.off("canplay", handleCanPlay);
      player?.off("playing", handleCanPlay);
      player?.off("error", handleError);
      player?.dispose();
      playerRef.current = null;
    };
  }, [fluid, src, sourceType]);

  useEffect(() => {
    if (paused) playerRef.current?.pause();
  }, [paused]);

  return (
    <div
      className={`video-player${className ? ` ${className}` : ""}`}
      data-vjs-player
    >
      <video
        ref={videoElementRef}
        className="video-js vjs-big-play-centered"
        playsInline
        aria-label="Video player with original audio"
      />
      {isLoading && !hasError && (
        <div className="video-player-status" role="status" aria-live="polite">
          Loading video…
        </div>
      )}
      {hasError && (
        <div className="video-player-status video-player-error" role="alert">
          This video couldn’t be played. Check that the video and audio codecs
          are supported by your browser.
        </div>
      )}
    </div>
  );
}
