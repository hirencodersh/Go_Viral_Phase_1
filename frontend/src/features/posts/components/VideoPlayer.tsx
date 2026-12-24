import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Minimize, Maximize, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { getVideoPosterUrl } from "../postMedia";
import { postsApi } from "../posts.api";

interface Props {
  src: string;
  sourceType?: string;
  poster?: string;
  className?: string;
  paused?: boolean;
  fluid?: boolean;
  keepControlsVisible?: boolean;
  aspectRatio?: number;
  fixedAspectRatio?: number;
  trimStart?: number;
  trimEnd?: number;
  trimSource?: boolean;
  trimFailed?: boolean;
  /** When false, the post was saved without audio: force muted and disable unmute. */
  soundEnabled?: boolean;
  postId?: string;
  trackWatch?: boolean;
  onCreditsUpdated?: (engagementCredits: number) => void;
  onWatchMilestonesUpdated?: (awardedCredits: Array<"watch15" | "watch30">) => void;
}

function getSourceType(src: string, sourceType?: string): string | undefined {
  if (sourceType?.startsWith("video/")) return sourceType;
  const path = src.split(/[?#]/, 1)[0].toLowerCase();
  if (path.endsWith(".mp4")) return "video/mp4";
  if (path.endsWith(".mov")) return "video/quicktime";
  return undefined;
}

/**
 * Elements of every VideoPlayer that has started playback and not yet
 * paused. Starting a new video pauses all others, so only one video
 * plays at a time across the feed, Explore, and Post Details.
 */
const playingVideoElements = new Set<HTMLVideoElement>();

export function VideoPlayer({
  src,
  sourceType,
  poster,
  className,
  paused = false,
  aspectRatio: savedAspectRatio,
  fixedAspectRatio,
  trimStart = 0,
  trimEnd = 0,
  trimSource = false,
  trimFailed = false,
  soundEnabled = true,
  postId,
  trackWatch = false,
  onCreditsUpdated,
  onWatchMilestonesUpdated,
}: Props) {
  const playerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [measuredAspect, setMeasuredAspect] = useState<{ src: string; ratio: number } | null>(null);
  const [hasError, setHasError] = useState(false);
  const [startedSrc, setStartedSrc] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isActuallyPlaying, setIsActuallyPlaying] = useState(false);
  const [isAtLeastHalfVisible, setIsAtLeastHalfVisible] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState(
    typeof document !== "undefined" && document.visibilityState === "visible"
  );
  const [playbackRate, setPlaybackRate] = useState(1);
  const [watchSignalError, setWatchSignalError] = useState<string | null>(null);
  const watchRequestQueueRef = useRef<Promise<void>>(Promise.resolve());
  const onCreditsUpdatedRef = useRef(onCreditsUpdated);
  const onWatchMilestonesUpdatedRef = useRef(onWatchMilestonesUpdated);
  const soundDisabled = soundEnabled === false;
  const [isMuted, setIsMuted] = useState(soundDisabled);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  // Use the same clip controls for the source and processed exports. The
  // source needs absolute trim times; the processed export starts at zero.
  const useTrimControls = trimEnd > trimStart;
  const clipStart = useTrimControls && trimSource ? trimStart : 0;
  const clipEnd = useTrimControls
    ? trimSource
      ? trimEnd
      : trimEnd - trimStart
    : 0;
  const fallbackAspect = savedAspectRatio && Number.isFinite(savedAspectRatio) ? savedAspectRatio : 16 / 9;
  const sourceAspectRatio = measuredAspect?.src === src ? measuredAspect.ratio : fallbackAspect;
  const aspectRatio = fixedAspectRatio ?? sourceAspectRatio;
  const isHorizontalVideo = sourceAspectRatio >= 1;
  const resolvedPoster = poster ?? getVideoPosterUrl(src);
  const resolvedType = getSourceType(src, sourceType);
  const wrapperStyle = {
    "--video-aspect": aspectRatio,
    "--video-source-aspect": sourceAspectRatio,
  } as CSSProperties;
  const clipDuration = useTrimControls ? Math.max(0, clipEnd - clipStart) : 0;
  const clipProgress = useTrimControls
    ? Math.min(clipDuration, Math.max(0, playbackTime - clipStart))
    : 0;
  const controlDuration = useTrimControls ? clipDuration : mediaDuration;
  const controlProgress = useTrimControls
    ? clipProgress
    : Math.min(mediaDuration, Math.max(0, playbackTime));

  const formatTime = (time: number) => {
    if (time < 60) return `${time.toFixed(1)}s`;
    const totalSeconds = Math.max(0, Math.floor(time));
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
  };

  useEffect(() => {
    if (paused) videoRef.current?.pause();
  }, [paused]);

  // Pause when the player scrolls completely out of the viewport (e.g.
  // scrolling down the Home feed). Playback is not auto-resumed when it
  // scrolls back — the user presses play again.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        setIsAtLeastHalfVisible(
          entry.isIntersecting && entry.intersectionRatio >= 0.5
        );
        if (!entry.isIntersecting && !video.paused) video.pause();
      });
    }, { threshold: [0, 0.5] });
    observer.observe(video);
    return () => {
      observer.disconnect();
      playingVideoElements.delete(video);
    };
  }, []);

  // A post saved with "Keep original audio" unchecked must never play
  // sound — including the processing preview, which plays the original
  // upload (still carrying its audio track) until the muted export ready.
  // The displayed muted state is derived from `soundDisabled` below, so
  // this effect only needs to sync the media element itself.
  useEffect(() => {
    if (!soundDisabled) return;
    if (videoRef.current) {
      videoRef.current.muted = true;
    }
  }, [soundDisabled, src]);
  const effectiveMuted = soundDisabled || isMuted;

  useEffect(() => {
    onCreditsUpdatedRef.current = onCreditsUpdated;
  }, [onCreditsUpdated]);

  useEffect(() => {
    onWatchMilestonesUpdatedRef.current = onWatchMilestonesUpdated;
  }, [onWatchMilestonesUpdated]);

  const sendWatchSignal = useCallback((signal: "watching" | "stopped") => {
    if (!trackWatch || !postId) return;
    const video = videoRef.current;
    const currentTime = video?.currentTime ?? 0;
    const currentRate = video?.playbackRate ?? playbackRate;
    watchRequestQueueRef.current = watchRequestQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const result = await postsApi.signalVideoWatch(
          postId,
          signal,
          Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0,
          Number.isFinite(currentRate) ? currentRate : 1
        );
        setWatchSignalError(null);
        onCreditsUpdatedRef.current?.(result.engagementCredits);
        onWatchMilestonesUpdatedRef.current?.(result.awardedCredits);
      })
      .catch((error) => setWatchSignalError(getApiErrorMessage(error)));
  }, [playbackRate, postId, trackWatch]);

  const isWatchQualified =
    trackWatch &&
    Boolean(postId) &&
    isActuallyPlaying &&
    isAtLeastHalfVisible &&
    isTabVisible &&
    playbackRate === 1;

  useEffect(() => {
    if (!isWatchQualified) return;
    sendWatchSignal("watching");
    const heartbeat = window.setInterval(
      () => sendWatchSignal("watching"),
      5_000
    );
    return () => {
      window.clearInterval(heartbeat);
      sendWatchSignal("stopped");
    };
  }, [isWatchQualified, postId, sendWatchSignal, src]);

  useEffect(() => {
    const updateVisibility = () => {
      setIsTabVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", updateVisibility);
    updateVisibility();
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      setNativeFullscreen(document.fullscreenElement === playerRef.current);
      setFallbackFullscreen(false);
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    if (!fallbackFullscreen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFallbackFullscreen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fallbackFullscreen]);

  const enterFullscreen = () => {
    const player = playerRef.current;
    if (document.fullscreenElement === player) {
      void document.exitFullscreen();
      return;
    }
    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      return;
    }
    if (player?.requestFullscreen) {
      void player.requestFullscreen().catch(() => setFallbackFullscreen(true));
    } else {
      setFallbackFullscreen(true);
    }
  };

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
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      setMediaDuration(video.duration);
    }
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setMeasuredAspect({ src, ratio: video.videoWidth / video.videoHeight });
    }
    setHasError(false);
  };

  const clampToClip = (time: number) =>
    Math.min(Math.max(time, clipStart), Math.max(clipStart, clipEnd - 0.01));

  const handleSeeking = () => {
    const video = videoRef.current;
    if (!video) return;
    setIsActuallyPlaying(false);
    if (!useTrimControls) return;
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
    <div
      ref={playerRef}
      className={`video-player${className ? ` ${className}` : ""}${isHorizontalVideo ? " video-player-horizontal" : ""}${fallbackFullscreen ? " video-player-fallback-fullscreen" : ""}`}
      style={wrapperStyle}
    >
      <video
        ref={videoRef}
        className="video-player-native"
        poster={resolvedPoster}
        controls={false}
        playsInline
        muted={soundDisabled}
        preload="metadata"
        onLoadedMetadata={updateAspectRatio}
        onPlay={() => {
          const video = videoRef.current;
          if (video) {
            // Only one video at a time: pause every other active player.
            playingVideoElements.forEach((other) => {
              if (other !== video && !other.paused) other.pause();
            });
            playingVideoElements.add(video);
          }
          if (video && useTrimControls && (video.currentTime < clipStart || video.currentTime >= clipEnd)) {
            video.currentTime = clipStart;
          }
          setIsPlaying(true);
        }}
        onPlaying={() => {
          setStartedSrc(src);
          setIsActuallyPlaying(true);
          setPlaybackRate(videoRef.current?.playbackRate ?? 1);
        }}
        onPause={() => {
          if (videoRef.current) playingVideoElements.delete(videoRef.current);
          setIsPlaying(false);
          setIsActuallyPlaying(false);
        }}
        onWaiting={() => setIsActuallyPlaying(false)}
        onEnded={() => setIsActuallyPlaying(false)}
        onRateChange={() => setPlaybackRate(videoRef.current?.playbackRate ?? 1)}
        onSeeked={() => {
          const video = videoRef.current;
          if (video && !video.paused && video.readyState >= 3) {
            setIsActuallyPlaying(true);
          }
        }}
        onSeeking={handleSeeking}
        onTimeUpdate={handleTimeUpdate}
        onDurationChange={updateAspectRatio}
        onCanPlay={() => setHasError(false)}
        onError={() => setHasError(true)}
        aria-label={soundDisabled ? "Muted video player" : "Video player with original audio"}
        onTimeUpdateCapture={() => {
          if (videoRef.current) {
            setPlaybackTime(videoRef.current.currentTime);
          }
        }}
      >
        <source src={src} type={resolvedType} />
      </video>
      {!trimFailed && (
        <div className="video-player-trim-controls" aria-label="Video playback controls">
          <button
            type="button"
            aria-label={isPlaying ? "Pause video" : "Play video"}
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              if (video.paused) void video.play();
              else video.pause();
            }}
          >
            {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" fill="currentColor" />}
          </button>
          <span className="video-player-trim-time">
            {formatTime(controlProgress)}
          </span>
          <input
            type="range"
            min={0}
            max={controlDuration || 0.01}
            step={0.01}
            value={controlProgress}
            disabled={controlDuration <= 0}
            aria-label={useTrimControls ? "Seek within selected video segment" : "Seek video"}
            onChange={(event) => {
              const nextTime = (useTrimControls ? clipStart : 0) + Number(event.target.value);
              if (videoRef.current) videoRef.current.currentTime = nextTime;
              setPlaybackTime(nextTime);
            }}
          />
          <span className="video-player-trim-time">{formatTime(controlDuration)}</span>
          <button
            type="button"
            aria-label={
              soundDisabled ? "Video is muted" : effectiveMuted ? "Unmute video" : "Mute video"
            }
            disabled={soundDisabled}
            title={soundDisabled ? "This video was posted without sound" : undefined}
            onClick={() => {
              const video = videoRef.current;
              if (!video || soundDisabled) return;
              video.muted = !video.muted;
              setIsMuted(video.muted);
            }}
          >
            {effectiveMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
          </button>
          <button type="button" aria-label={nativeFullscreen || fallbackFullscreen ? "Exit fullscreen" : "View video fullscreen"} onClick={enterFullscreen}>
            {nativeFullscreen || fallbackFullscreen ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
          </button>
        </div>
      )}
      {fallbackFullscreen && (
        <button
          className="video-player-fullscreen-exit"
          type="button"
          aria-label="Exit fullscreen"
          title="Exit fullscreen"
          onClick={() => setFallbackFullscreen(false)}
        >
          <X aria-hidden="true" />
        </button>
      )}
      {trimFailed && (
        <div className="video-player-status video-player-error" role="status">
          The trimmed video could not be prepared.
        </div>
      )}
      {!trimFailed && (resolvedPoster || useTrimControls) && startedSrc !== src && !hasError && (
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
      {trackWatch && watchSignalError && (
        <div className="video-watch-status" role="status">
          Watch credit tracking is temporarily unavailable. {watchSignalError}
        </div>
      )}
    </div>
  );
}
