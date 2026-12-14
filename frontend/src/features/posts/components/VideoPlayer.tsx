import { useEffect, useRef, useState, type CSSProperties } from "react";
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
  const [aspectRatio, setAspectRatio] = useState(savedAspectRatio || 16 / 9);
  const [hasError, setHasError] = useState(false);
  const resolvedPoster = poster ?? getVideoPosterUrl(src);
  const resolvedType = getSourceType(src, sourceType);
  const wrapperStyle = { "--video-aspect": aspectRatio } as CSSProperties;

  useEffect(() => {
    setAspectRatio(
      savedAspectRatio && Number.isFinite(savedAspectRatio) ? savedAspectRatio : 16 / 9
    );
  }, [savedAspectRatio, src]);

  useEffect(() => {
    if (paused) videoRef.current?.pause();
  }, [paused]);

  const updateAspectRatio = () => {
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setAspectRatio(video.videoWidth / video.videoHeight);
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
        onCanPlay={() => setHasError(false)}
        onError={() => setHasError(true)}
        aria-label="Video player with original audio"
      >
        <source src={src} type={resolvedType} />
      </video>
      {hasError && (
        <div className="video-player-status video-player-error" role="alert">
          This video could not be played. The source format or network response is unsupported.
        </div>
      )}
    </div>
  );
}
