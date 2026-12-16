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
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [measuredAspect, setMeasuredAspect] = useState<{ src: string; ratio: number } | null>(null);
  const [hasError, setHasError] = useState(false);
  const [startedSrc, setStartedSrc] = useState<string | null>(null);
  const fallbackAspect = savedAspectRatio && Number.isFinite(savedAspectRatio) ? savedAspectRatio : 16 / 9;
  const aspectRatio = measuredAspect?.src === src ? measuredAspect.ratio : fallbackAspect;
  const resolvedPoster = poster ?? getVideoPosterUrl(src);
  const resolvedType = getSourceType(src, sourceType);
  const wrapperStyle = { "--video-aspect": aspectRatio } as CSSProperties;

  useEffect(() => {
    if (paused) videoRef.current?.pause();
  }, [paused]);

  const updateAspectRatio = () => {
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setMeasuredAspect({ src, ratio: video.videoWidth / video.videoHeight });
    }
    setHasError(false);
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
        onPlay={() => setStartedSrc(src)}
        onCanPlay={() => setHasError(false)}
        onError={() => setHasError(true)}
        aria-label="Video player with original audio"
      >
        <source src={src} type={resolvedType} />
      </video>
      {resolvedPoster && startedSrc !== src && !hasError && (
        <button
          className="video-player-cover"
          type="button"
          aria-label="Play video"
          onClick={() => { void videoRef.current?.play(); }}
        >
          <img src={resolvedPoster} alt="" />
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
