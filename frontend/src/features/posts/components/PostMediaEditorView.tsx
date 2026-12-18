import Cropper from "react-easy-crop";
import { X } from "lucide-react";
import {
  useRef,
  useEffect,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CROP_RATIO_OPTIONS,
  type PostMediaEditorController,
} from "../usePostMediaEditor";

interface Props {
  controller: PostMediaEditorController;
  disabled?: boolean;
  idPrefix?: string;
  showVideoTrim?: boolean;
  showVideoSound?: boolean;
  onReplaceImage?: () => void;
  replaceImageLabel?: string;
  onRemoveImage?: (index: number) => void;
}

const ratioLabel = (aspect: number) =>
  aspect === 1 ? "1:1" : Math.abs(aspect - 4 / 5) < 0.001 ? "4:5" : "1.91:1";

interface VideoTrimSelectorProps {
  duration: number;
  start: number;
  end: number;
  poster: string;
  disabled: boolean;
  onStartChange: (value: number) => void;
  onEndChange: (value: number) => void;
}

function VideoTrimSelector({
  duration,
  start,
  end,
  poster,
  disabled,
  onStartChange,
  onEndChange,
}: VideoTrimSelectorProps) {
  const dragHandle = useRef<"start" | "end" | null>(null);
  const startPercent = duration > 0 ? (start / duration) * 100 : 0;
  const endPercent = duration > 0 ? (end / duration) * 100 : 100;

  const valueAtPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = Math.min(
      1,
      Math.max(0, (event.clientX - bounds.left) / bounds.width)
    );
    return progress * duration;
  };

  const updateHandle = (handle: "start" | "end", value: number) => {
    if (handle === "start") onStartChange(value);
    else onEndChange(value);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || duration <= 0) return;
    const selectedHandle = (event.target as HTMLElement)
      .closest<HTMLElement>("[data-trim-handle]")
      ?.dataset.trimHandle;
    const value = valueAtPointer(event);
    const handle =
      selectedHandle === "start" || selectedHandle === "end"
        ? selectedHandle
        : Math.abs(value - start) <= Math.abs(value - end)
          ? "start"
          : "end";
    dragHandle.current = handle;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateHandle(handle, value);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragHandle.current) {
      updateHandle(dragHandle.current, valueAtPointer(event));
    }
  };

  const handleKeyDown = (
    handle: "start" | "end",
    event: ReactKeyboardEvent<HTMLSpanElement>
  ) => {
    const current = handle === "start" ? start : end;
    const step = event.shiftKey ? 0.5 : 0.05;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      updateHandle(handle, current - step);
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      updateHandle(handle, current + step);
    }
  };

  return (
    <div className="video-trim-selector">
      <div
        className={`video-trim-strip${disabled ? " is-disabled" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={() => {
          dragHandle.current = null;
        }}
        onPointerCancel={() => {
          dragHandle.current = null;
        }}
        aria-label="Select the video segment by dragging either edge"
      >
        <div className="video-trim-thumbnails" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            poster ? (
              <img key={index} src={poster} alt="" />
            ) : (
              <span key={index} />
            )
          ))}
        </div>
        <div
          className="video-trim-shade video-trim-shade-start"
          style={{ width: `${startPercent}%` }}
        />
        <div
          className="video-trim-shade video-trim-shade-end"
          style={{ left: `${endPercent}%` }}
        />
        <div
          className="video-trim-selection"
          style={{
            left: `${startPercent}%`,
            width: `${Math.max(0, endPercent - startPercent)}%`,
          }}
        />
        {(["start", "end"] as const).map((handle) => {
          const value = handle === "start" ? start : end;
          const position = handle === "start" ? startPercent : endPercent;
          return (
            <span
              key={handle}
              className={`video-trim-handle video-trim-handle-${handle}`}
              data-trim-handle={handle}
              style={{ left: `${position}%` }}
              role="slider"
              aria-label={`${handle === "start" ? "Clip start" : "Clip end"} time`}
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={value}
              aria-valuetext={`${value.toFixed(2)} seconds`}
              tabIndex={disabled ? -1 : 0}
              onKeyDown={(event) => handleKeyDown(handle, event)}
            />
          );
        })}
      </div>
      <div className="video-trim-time-labels">
        <span>Start · {start.toFixed(2)}s</span>
        <span>End · {end.toFixed(2)}s</span>
      </div>
    </div>
  );
}

interface VideoCoverFrame {
  time: number;
  url: string;
}

function VideoCoverFrameSelector({
  src,
  duration,
  selectedTime,
  disabled,
  onSelect,
}: {
  src: string;
  duration: number;
  selectedTime: number;
  disabled: boolean;
  onSelect: (time: number) => void;
}) {
  const [frames, setFrames] = useState<VideoCoverFrame[]>([]);
  const stripRef = useRef<HTMLDivElement>(null);
  const dragHandle = useRef<"start" | "end" | null>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });

  useEffect(() => {
    if (!duration) return;
    const width = duration / 5;
    const start = Math.max(0, Math.min(duration - width, selectedTime - width / 2));
    setSelection({ start, end: start + width });
  }, [src, duration]);

  const timeAtPointer = (clientX: number) => {
    const bounds = stripRef.current?.getBoundingClientRect();
    if (!bounds?.width || !duration) return 0;
    const progress = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
    return progress * duration;
  };

  const updateSelectionEdge = (edge: "start" | "end", time: number) => {
    const minGap = Math.max(0.05, duration / 100);
    const next = edge === "start"
      ? { start: Math.min(Math.max(0, time), selection.end - minGap), end: selection.end }
      : { start: selection.start, end: Math.max(Math.min(duration, time), selection.start + minGap) };
    setSelection(next);
    onSelect((next.start + next.end) / 2);
  };

  const startDraggingEdge = (edge: "start" | "end", event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragHandle.current = edge;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  useEffect(() => {
    let cancelled = false;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";
    video.src = src;

    const loadFrames = async () => {
      try {
        if (video.readyState < 1) {
          await new Promise<void>((resolve, reject) => {
            video.addEventListener("loadedmetadata", () => resolve(), { once: true });
            video.addEventListener("error", () => reject(new Error("Video frame preview unavailable")), { once: true });
          });
        }
        if (video.readyState < 2) {
          await new Promise<void>((resolve, reject) => {
            video.addEventListener("loadeddata", () => resolve(), { once: true });
            video.addEventListener("error", () => reject(new Error("Video frame preview unavailable")), { once: true });
          });
        }
        const frameCount = 5;
        const frameTimes = Array.from({ length: frameCount }, (_, index) =>
          Math.min(Math.max(0, duration - 0.05), (duration * index) / (frameCount - 1))
        );
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 240 / (video.videoWidth || 240));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) return;

        const captured: VideoCoverFrame[] = [];
        for (const time of frameTimes) {
          if (cancelled) return;
          if (Math.abs(video.currentTime - time) > 0.01) {
            await new Promise<void>((resolve, reject) => {
              video.addEventListener("seeked", () => resolve(), { once: true });
              video.addEventListener("error", () => reject(new Error("Video frame preview unavailable")), { once: true });
              video.currentTime = time;
            });
          }
          if (cancelled) return;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          captured.push({ time, url: canvas.toDataURL("image/jpeg", 0.75) });
          setFrames([...captured]);
        }
      } catch {
        if (!cancelled) setFrames([]);
      }
    };

    void loadFrames();
    return () => {
      cancelled = true;
      video.removeAttribute("src");
      video.load();
    };
  }, [src, duration]);

  const selectedFrameIndex = frames.reduce(
    (closest, frame, index) =>
      Math.abs(frame.time - selectedTime) < Math.abs(frames[closest].time - selectedTime)
        ? index
        : closest,
    0
  );

  if (!frames.length) return null;
  return (
    <div
      ref={stripRef}
      className={`video-cover-frame-strip${disabled ? " is-disabled" : ""}`}
      role="group"
      aria-label="Choose a cover frame by dragging the start or end cover handles."
    >
      {frames.map((frame, index) => (
        <button
          key={`${frame.time}-${index}`}
          type="button"
          className={`video-cover-frame${index === selectedFrameIndex ? " is-selected" : ""}`}
          disabled={disabled}
          aria-label={`Use frame at ${frame.time.toFixed(1)} seconds as the cover`}
          aria-pressed={index === selectedFrameIndex}
          onClick={() => {
            const width = selection.end - selection.start;
            const start = Math.max(0, Math.min(duration - width, frame.time - width / 2));
            setSelection({ start, end: start + width });
            onSelect(frame.time);
          }}
        >
          <img src={frame.url} alt="" />
        </button>
      ))}
      <div
        className="video-cover-current-frame"
        aria-hidden="true"
        style={{
          left: `${(Math.min(duration, Math.max(0, selectedTime)) / Math.max(duration, 0.01)) * 100}%`,
          width: `${100 / frames.length}%`,
        }}
      />
      <div
        className="video-cover-selection-window"
        style={{
          left: `${(selection.start / Math.max(duration, 0.01)) * 100}%`,
          width: `${((selection.end - selection.start) / Math.max(duration, 0.01)) * 100}%`,
        }}
      >
        {(["start", "end"] as const).map((edge) => {
          const value = edge === "start" ? selection.start : selection.end;
          return (
            <button
              key={edge}
              type="button"
              className={`video-cover-selection-handle video-cover-selection-handle-${edge}`}
              disabled={disabled || !duration}
              role="slider"
              aria-label={`Cover selection ${edge}`}
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={value}
              onPointerDown={(event) => startDraggingEdge(edge, event)}
              onPointerMove={(event) => {
                if (dragHandle.current !== edge) return;
                updateSelectionEdge(edge, timeAtPointer(event.clientX));
              }}
              onPointerUp={(event) => {
                dragHandle.current = null;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
              }}
              onPointerCancel={() => { dragHandle.current = null; }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                updateSelectionEdge(edge, value + (event.key === "ArrowRight" ? 0.1 : -0.1));
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function PostMediaEditorView({
  controller,
  disabled = false,
  idPrefix = "post",
  showVideoTrim = true,
  showVideoSound = true,
  onReplaceImage,
  replaceImageLabel,
  onRemoveImage,
}: Props) {
  const {
    items,
    mediaKind,
    isMultiImage,
    activeMediaIndex,
    previewUrl,
    mediaError,
    activeCropAspect,
    activeCropPosition,
    activeCropZoom,
    activeInitialCropArea,
    imagePreviewMode,
    videoElementRef,
    videoDuration,
    videoTrimStart,
    videoTrimEnd,
    videoCoverTime,
    videoSoundEnabled,
    videoPreviewPoster,
    videoPreviewAspectRatio,
    videoPreviewError,
    coverPreviewUrl,
    videoCoverFileUrl,
    videoCoverCropPosition,
    videoCoverCropZoom,
    customCoverUrl,
    hasExistingCustomCover,
    removeCustomCover,
  } = controller;

  if (!previewUrl || mediaKind === null) return null;

  if (mediaKind === "video") {
    const trimDuration = Math.max(0, videoTrimEnd - videoTrimStart);

    return (
      <div className="create-post-video-upload-preview">
        <div className="video-edit-preview">
          <div
            className="post-crop-stage video-edit-player"
            style={{ aspectRatio: String(videoPreviewAspectRatio) }}
          >
            {videoPreviewError && coverPreviewUrl ? (
              <img
                src={coverPreviewUrl}
                alt="Video preview"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            ) : videoPreviewError ? (
              <div className="upload-video-preview-fallback" role="status">
                This codec can’t preview in your browser. It will be converted
                for playback after upload.
              </div>
            ) : (
              <video
                ref={videoElementRef}
                src={previewUrl}
                controls
                playsInline
                muted={!videoSoundEnabled}
                preload="metadata"
                poster={coverPreviewUrl || undefined}
                onError={() => controller.setVideoPreviewError(true)}
                onCanPlay={() => controller.setVideoPreviewError(false)}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            )}
          </div>
          <aside className="video-edit-controls">
            <section className="video-edit-control-section">
              <div className="video-edit-section-heading">
                <h3>Cover photo</h3>
                <label className="video-cover-file-picker">
                  Select from device
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.jfif,.png,.webp"
                    disabled={disabled}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) controller.selectVideoCoverFile(file);
                    }}
                  />
                </label>
              </div>
              <VideoCoverFrameSelector
                src={previewUrl}
                duration={videoDuration}
                selectedTime={videoCoverTime}
                disabled={disabled || !videoDuration}
                onSelect={(time) => {
                  controller.useFrameAsCover();
                  controller.setVideoCoverTimeValue(time);
                }}
              />
              {videoCoverFileUrl ? (
                <div
                  className="video-cover-crop-stage"
                  style={{ aspectRatio: String(videoPreviewAspectRatio) }}
                >
                  <Cropper
                    image={videoCoverFileUrl}
                    crop={videoCoverCropPosition}
                    zoom={videoCoverCropZoom}
                    aspect={videoPreviewAspectRatio}
                    onCropChange={(position) => {
                      controller.setVideoCoverCropPosition(position);
                      controller.setVideoCoverCropArea(null);
                    }}
                    onZoomChange={(zoom) => {
                      controller.setVideoCoverCropZoom(zoom);
                      controller.setVideoCoverCropArea(null);
                    }}
                    onCropComplete={(_, area) =>
                      controller.setVideoCoverCropArea(area)
                    }
                    restrictPosition
                  />
                </div>
              ) : hasExistingCustomCover && customCoverUrl && !removeCustomCover ? (
                <div
                  className="video-cover-current-preview"
                  style={{ aspectRatio: String(videoPreviewAspectRatio) }}
                >
                  <img src={customCoverUrl} alt="Current cover photo" />
                </div>
              ) : null}
            </section>
            {showVideoTrim && (
            <section className="video-edit-control-section">
              <h3>Trim</h3>
              <VideoTrimSelector
                duration={videoDuration}
                start={videoTrimStart}
                end={videoTrimEnd}
                poster={videoPreviewPoster}
                disabled={disabled || !videoDuration}
                onStartChange={controller.setVideoTrimStartValue}
                onEndChange={controller.setVideoTrimEndValue}
              />
              {videoDuration > 0 && (
                <p className="video-edit-hint" role="status">
                  Drag either edge to adjust clip length · {trimDuration.toFixed(2)}s
                </p>
              )}
            </section>
            )}
            {showVideoSound && (
            <label className="video-sound-toggle">
              <span>Keep original audio</span>
              <input
                type="checkbox"
                checked={videoSoundEnabled}
                disabled={disabled}
                onChange={(event) =>
                  controller.setVideoSoundEnabledValue(event.target.checked)
                }
              />
            </label>
            )}
          </aside>
        </div>
        {mediaError && (
          <span className="field-error" role="alert">
            {mediaError}
          </span>
        )}
      </div>
    );
  }

  if (mediaKind === "image") {
    const activeItem = items[activeMediaIndex] ?? items[0];
    const currentAspectLabel = ratioLabel(activeCropAspect);
    return (
      <div className="post-crop-editor">
        <div className="post-crop-ratios" role="group" aria-label="Photo crop ratio">
          {CROP_RATIO_OPTIONS.map((option) => (
            <button
              key={option.label}
              className={activeCropAspect === option.ratio ? "selected" : ""}
              type="button"
              onClick={() => controller.changeCropAspect(option.ratio)}
              disabled={disabled}
            >
              {option.label}
              {option.ratio === 4 / 5 ? " · Default" : ""}
            </button>
          ))}
        </div>
        <div className="post-crop-live-model" aria-live="polite">
          <span className="field-label">
            {imagePreviewMode === "feed" ? "Feed preview" : "Profile grid preview"}
            {isMultiImage
              ? ` · Image ${activeMediaIndex + 1} of ${items.length}`
              : ""}
          </span>
          <div
            className={`post-crop-stage${
              imagePreviewMode === "profile-grid"
                ? " post-crop-stage-grid post-crop-stage-preview-only"
                : ""
            }`}
            style={{
              aspectRatio:
                imagePreviewMode === "profile-grid"
                  ? "3 / 4"
                  : `${activeCropAspect}`,
            }}
            aria-label={
              imagePreviewMode === "profile-grid"
                ? "3 by 4 profile grid crop"
                : "Feed image crop"
            }
          >
            <Cropper
              image={previewUrl}
              crop={activeCropPosition}
              zoom={activeCropZoom}
              aspect={imagePreviewMode === "profile-grid" ? 3 / 4 : activeCropAspect}
              initialCroppedAreaPixels={activeInitialCropArea}
              onCropChange={controller.setCropPosition}
              onZoomChange={controller.setCropZoom}
              onCropComplete={(_, area) => controller.handleCropComplete(area)}
              onInteractionStart={controller.markCropInteraction}
              restrictPosition
            />
          </div>
        </div>
        <label className="post-crop-zoom">
          Zoom{" "}
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={activeCropZoom}
            disabled={disabled || imagePreviewMode === "profile-grid"}
            onChange={(event) =>
              controller.setCropZoomValue(Number(event.target.value))
            }
          />
        </label>
        {isMultiImage && (
          <>
            <p className="multi-image-selection-summary" role="status">
              {items.length} of 5 images selected · Image {activeMediaIndex + 1} of{" "}
              {items.length} · {currentAspectLabel} feed crop
            </p>
            <div
              className="multi-image-thumbnails"
              role="group"
              aria-label="Choose image to edit and preview"
            >
              {items.map((item, index) => (
                <div className="multi-image-thumbnail-item" key={item.id}>
                  <button
                    className={activeMediaIndex === index ? "selected" : ""}
                    type="button"
                    aria-label={`Edit image ${index + 1}: ${item.name}`}
                    title={`${index + 1}. ${item.name}`}
                    aria-pressed={activeMediaIndex === index}
                    onClick={() => controller.setActiveIndex(index)}
                    disabled={disabled}
                  >
                    <img src={item.previewUrl} alt="" />
                    <span>{index + 1}</span>
                    <small>{item.name}</small>
                  </button>
                  {onRemoveImage && (
                    <button
                      className="multi-image-remove"
                      type="button"
                      aria-label={`Remove image ${index + 1}`}
                      title={`Remove image ${index + 1}`}
                      onClick={() => onRemoveImage(index)}
                      disabled={disabled}
                    >
                      <X aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        <div className="post-crop-previews" role="group" aria-label="Choose live post preview">
          {(
            [
              {
                label: "Feed",
                detail: `${currentAspectLabel} post crop`,
                mode: "feed",
                ratio: activeCropAspect,
              },
              {
                label: "Profile grid",
                detail: "3:4 thumbnail",
                mode: "profile-grid",
                ratio: 3 / 4,
              },
            ] as const
          ).map((preview) => (
            <button
              key={preview.mode}
              className={`post-crop-preview${
                imagePreviewMode === preview.mode ? " selected" : ""
              }`}
              type="button"
              aria-pressed={imagePreviewMode === preview.mode}
              onClick={() => controller.setImagePreviewMode(preview.mode)}
              disabled={disabled}
            >
              <span>{preview.label}</span>
              <span
                className="post-crop-preview-image"
                style={{ aspectRatio: `${preview.ratio}` }}
              >
                <img src={previewUrl} alt="" />
              </span>
              <span className="post-crop-preview-detail">{preview.detail}</span>
            </button>
          ))}
        </div>
        {onReplaceImage && (
          <button
            className="button button-secondary replace-post-image"
            type="button"
            onClick={onReplaceImage}
            disabled={disabled}
          >
            {replaceImageLabel ??
              `Replace image ${activeMediaIndex + 1}`}
          </button>
        )}
        {!isMultiImage && onRemoveImage && (
          <button
            className="button button-secondary remove-post-image"
            type="button"
            onClick={() => onRemoveImage(activeMediaIndex)}
            disabled={disabled}
          >
            <X aria-hidden="true" />
            Remove image
          </button>
        )}
        <p className="create-post-help">
          {imagePreviewMode === "profile-grid"
            ? "Profile grid previews how this photo is cropped at 3:4. Switch to Feed to adjust the crop."
            : "Switch to Profile grid to preview the 3:4 thumbnail; profile thumbnails use the feed crop area."}
        </p>
        {mediaError && (
          <span className="field-error" role="alert">
            {mediaError}
          </span>
        )}
        {!activeItem && (
          <span className="field-error" role="alert">
            Choose a photo to edit.
          </span>
        )}
        <span className="visually-hidden" id={`${idPrefix}-media-help-note`}>
          Cropping applies to the selected photo only.
        </span>
      </div>
    );
  }

  return null;
}
