import { useEffect, useRef, useState, type CSSProperties } from "react";
import "video.js/dist/video-js.css";
import { getVideoPosterUrl } from "../postMedia";

type VideoJsPlayer = ReturnType<(typeof import("video.js"))["default"]>;

interface Props {
  src: string;
  sourceType?: string;
  poster?: string;
  className?: string;
  paused?: boolean;
  fluid?: boolean;
  keepControlsVisible?: boolean;
  aspectRatio?: number;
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
  poster,
  className,
  paused = false,
  fluid = false,
  keepControlsVisible = false,
  aspectRatio: savedAspectRatio,
}: Props) {
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<VideoJsPlayer | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<string>(savedAspectRatio ? String(savedAspectRatio) : "16 / 9");
  const resolvedPoster = poster ?? getVideoPosterUrl(src);

  useEffect(() => {
    const videoElement = videoElementRef.current;
    if (!videoElement) return;

    const handleLoadStart = () => {
      setIsLoading(true);
      setHasError(false);
    };
    const handleReady = () => setIsLoading(false);
    const handleMetadata = () => {
      setIsLoading(false);
      const activePlayer = playerRef.current;
      const width = activePlayer?.videoWidth() ?? 0;
      const height = activePlayer?.videoHeight() ?? 0;
      if (width > 0 && height > 0) {
        const clamped = Math.min(1.91, Math.max(9 / 16, width / height));
        setAspectRatio(String(Number(clamped.toFixed(4))));
      }
    };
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
          ...(keepControlsVisible ? { inactivityTimeout: 0 } : {}),
          muted: false,
          playsinline: true,
          preload: "metadata",
          responsive: true,
          ...(resolvedPoster ? { poster: resolvedPoster } : {}),
          sources: [{ src, ...(type ? { type } : {}) }],
        });
        playerRef.current = player;
        player.on("loadstart", handleLoadStart);
        player.on("loadedmetadata", handleMetadata);
        player.on("loadeddata", handleReady);
        player.on("canplay", handleReady);
        player.on("playing", handleReady);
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
      player?.off("loadedmetadata", handleMetadata);
      player?.off("loadeddata", handleReady);
      player?.off("canplay", handleReady);
      player?.off("playing", handleReady);
      player?.off("error", handleError);
      player?.dispose();
      playerRef.current = null;
    };
  }, [fluid, keepControlsVisible, resolvedPoster, src, sourceType]);

  useEffect(() => {
    if (paused) playerRef.current?.pause();
  }, [paused]);

  const wrapperStyle = {
    "--video-aspect": aspectRatio,
  } as CSSProperties;

  return (
    <div
      className={`video-player${className ? ` ${className}` : ""}`}
      data-vjs-player
      style={wrapperStyle}
    >
      <video
        ref={videoElementRef}
        className="video-js vjs-big-play-centered"
        playsInline
        poster={resolvedPoster}
        aria-label="Video player with original audio"
      />
      {isLoading && !hasError && !resolvedPoster && (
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
