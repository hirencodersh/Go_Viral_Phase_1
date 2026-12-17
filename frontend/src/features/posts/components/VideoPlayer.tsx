import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Play } from "lucide-react";
import { getVideoPosterUrl } from "../postMedia";

interface Props {
  src: string;
  sourceType?: string;
  poster?: string;
  className?: string;
  paused?: boolean;
  fluid?: boolean;
  keepControlsVisible?: boolean;
  aspectRatio?: number;
  trimStart?: number;
  trimEnd?: number;
  trimSource?: boolean;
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
  aspectRatio: savedAspectRatio,
  trimStart = 0,
  trimEnd = 0,
  trimSource = false,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [measuredAspect, setMeasuredAspect] = useState<{ src: string; ratio: number } | null>(null);
  const [hasError, setHasError] = useState(false);
  const [startedSrc, setStartedSrc] = useState<string | null>(null);
  const useTrimControls = trimSource && trimEnd > trimStart;
  const clipStart = useTrimControls ? trimStart : 0;
  const clipEnd = useTrimControls ? trimEnd : 0;
  const fallbackAspect = savedAspectRatio && Number.isFinite(savedAspectRatio) ? savedAspectRatio : 16 / 9;
  const aspectRatio = measuredAspect?.src === src ? measuredAspect.ratio : fallbackAspect;
  const resolvedPoster = poster ?? getVideoPosterUrl(src);
  const resolvedType = getSourceType(src, sourceType);
  const wrapperStyle = { "--video-aspect": aspectRatio } as CSSProperties;

  useEffect(() => {
    if (paused) videoRef.current?.pause();
  }, [paused]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !useTrimControls) return;
    const seekToTrimStart = () => {
      if (video.currentTime < clipStart || video.currentTime >= clipEnd) {
        video.currentTime = clipStart;
      }
    };
    video.addEventListener("loadedmetadata", seekToTrimStart);
    video.addEventListener("loadeddata", seekToTrimStart);
    return () => {
      video.removeEventListener("loadedmetadata", seekToTrimStart);
      video.removeEventListener("loadeddata", seekToTrimStart);
    };
  }, [src, useTrimControls, clipStart, clipEnd]);

  const updateAspectRatio = () => {
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setMeasuredAspect({ src, ratio: video.videoWidth / video.videoHeight });
    }
    setHasError(false);
  };

  const clampToClip = (time: number) =>
    Math.min(Math.max(time, clipStart), Math.max(clipStart, clipEnd - 0.01));

  const handleSeeking = () => {
    const video = videoRef.current;
    if (!video || !useTrimControls) return;
    const bounded = clampToClip(video.currentTime);
    if (Math.abs(video.currentTime - bounded) > 0.02) video.currentTime = bounded;
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    if (useTrimControls && video.currentTime >= clipEnd - 0.015) {
      video.pause();
      video.currentTime = clipStart;
      return;
    }
    if (useTrimControls && video.currentTime < clipStart) {
      video.currentTime = clipStart;
      return;
    }
  };

  return (
    <div className={`video-player${className ? ` ${className}` : ""}`} style={wrapperStyle}>
      <video
        ref={videoRef}
        className="video-player-native"
        poster={resolvedPoster}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={updateAspectRatio}
        onPlay={() => {
          const video = videoRef.current;
          if (video && useTrimControls && (video.currentTime < clipStart || video.currentTime >= clipEnd)) {
            video.currentTime = clipStart;
          }
          setStartedSrc(src);
        }}
        onSeeking={handleSeeking}
        onTimeUpdate={handleTimeUpdate}
        onCanPlay={() => setHasError(false)}
        onError={() => setHasError(true)}
        aria-label="Video player with original audio"
      >
        <source src={src} type={resolvedType} />
      </video>
      {(resolvedPoster || useTrimControls) && startedSrc !== src && !hasError && (
        <button
          className="video-player-cover"
          type="button"
          aria-label="Play video"
          onClick={() => { void videoRef.current?.play(); }}
        >
          {resolvedPoster && <img src={resolvedPoster} alt="" />}
          <span><Play aria-hidden="true" fill="currentColor" /></span>
        </button>
      )}
      {hasError && (
        <div className="video-player-status video-player-error" role="alert">
          This video could not be played. The source format or network response is unsupported.
        </div>
      )}
    </div>
  );
}
