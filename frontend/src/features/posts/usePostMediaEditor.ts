import { useEffect, useRef, useState } from "react";
import type { Area } from "react-easy-crop";
import type { CropInstruction } from "./posts.api";
import { getPostMediaError, getPostMediaType } from "./postMedia";

export interface EditableImageMediaItem {
  id: string;
  kind: "image";
  name: string;
  previewUrl: string;
  crop?: CropInstruction | null;
}

export interface EditableVideoMediaItem {
  id: string;
  kind: "video";
  name: string;
  previewUrl: string;
  trimStart?: number;
  trimEnd?: number;
  coverTime?: number;
  soundEnabled?: boolean;
  customCoverUrl?: string;
  hasCustomCover?: boolean;
  aspectRatio?: number;
}

export type EditableMediaItem = EditableImageMediaItem | EditableVideoMediaItem;

export type ImagePreviewMode = "feed" | "profile-grid";

export interface VideoEditPayload {
  trimStart: number;
  trimEnd: number;
  coverTime: number;
  soundEnabled: boolean;
}

export interface ImageCropState {
  aspect: number;
  position: { x: number; y: number };
  zoom: number;
  area: Area | null;
  initialArea: Area | null;
  dirty: boolean;
}

export const CROP_RATIO_OPTIONS = [
  { label: "1:1", ratio: 1 },
  { label: "4:5", ratio: 4 / 5 },
  { label: "1.91:1", ratio: 1.91 },
] as const;

export const VIDEO_RATIO_ERROR =
  "Please upload a video between landscape 1.91:1 and vertical 9:16";
/** Video covers use the profile grid's 3:4 crop, within the accepted video ratio range. */
export const VIDEO_COVER_ASPECT_RATIO = 3 / 4;
export const VIDEO_MIN_TRIM_DURATION = 0.05;

export const roundVideoTime = (value: number): number =>
  Math.round(value * 100) / 100;
export const floorVideoTime = (value: number): number =>
  Math.floor(value * 100) / 100;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const defaultImageCropState = (aspect = 4 / 5): ImageCropState => ({
  aspect,
  position: { x: 0, y: 0 },
  zoom: 1,
  area: null,
  initialArea: null,
  dirty: false,
});

const cropStateFromInstruction = (
  crop?: CropInstruction | null
): ImageCropState => {
  if (!crop) return defaultImageCropState();
  const area: Area = {
    x: crop.x,
    y: crop.y,
    width: crop.width,
    height: crop.height,
  };
  return {
    aspect: crop.aspectRatio,
    position: { x: 0, y: 0 },
    zoom: 1,
    area,
    initialArea: area,
    dirty: false,
  };
};

const toCropInstruction = (
  area: Area,
  aspectRatio: number
): CropInstruction => ({
  x: area.x,
  y: area.y,
  width: area.width,
  height: area.height,
  aspectRatio,
});

export const cropCoverImage = async (file: File, area: Area): Promise<File> => {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1920 / area.width, 1920 / area.height);
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error(
      "Could not prepare the cover image. Please try another image."
    );
  }
  context.drawImage(
    bitmap,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    canvas.width,
    canvas.height
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92)
  );
  if (!blob) {
    throw new Error(
      "Could not prepare the cover image. Please try another image."
    );
  }
  return new File(
    [blob],
    `${file.name.replace(/\.[^.]+$/, "")}-cover.jpg`,
    { type: "image/jpeg" }
  );
};

interface VideoEditorState {
  duration: number;
  trimStart: number;
  trimEnd: number;
  /** `null` means the cover time has not been initialized yet. */
  coverTime: number | null;
  soundEnabled: boolean;
}

const clampVideoStateForDuration = (
  state: VideoEditorState,
  duration: number
): VideoEditorState => {
  if (!Number.isFinite(duration) || duration <= 0) {
    return { ...state, duration: 0 };
  }
  const flooredEnd = floorVideoTime(duration);
  const maxEnd = flooredEnd > 0 ? flooredEnd : duration;
  const minGap = Math.min(VIDEO_MIN_TRIM_DURATION, maxEnd);
  let start = clamp(roundVideoTime(state.trimStart || 0), 0, Math.max(0, maxEnd - minGap));
  let end =
    state.trimEnd > 0 ? roundVideoTime(state.trimEnd) : maxEnd;
  end = clamp(end, Math.min(maxEnd, start + minGap), maxEnd);
  if (end - start < minGap) {
    start = Math.max(0, end - minGap);
  }
  let cover =
    state.coverTime === null ? Math.min(1, duration) : roundVideoTime(state.coverTime);
  cover = clamp(cover, 0, duration);
  return {
    ...state,
    duration,
    trimStart: start,
    trimEnd: end,
    coverTime: cover,
  };
};

export function usePostMediaEditor(
  items: EditableMediaItem[],
  resetKey: string | number
) {
  const mediaKind = items[0]?.kind ?? null;
  const isMultiImage = mediaKind === "image" && items.length > 1;
  const firstItem = items[0] ?? null;
  const firstVideo = firstItem?.kind === "video" ? firstItem : null;

  const [previousResetKey, setPreviousResetKey] = useState(resetKey);
  const [previousItemsLength, setPreviousItemsLength] = useState(items.length);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [cropStates, setCropStates] = useState<ImageCropState[]>(() =>
    items.map((item) =>
      cropStateFromInstruction(item.kind === "image" ? item.crop : null)
    )
  );
  const [profileGridCropStates, setProfileGridCropStates] = useState<ImageCropState[]>(
    () => items.map(() => defaultImageCropState(VIDEO_COVER_ASPECT_RATIO))
  );
  const [imagePreviewMode, setImagePreviewMode] =
    useState<ImagePreviewMode>("feed");
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [videoState, setVideoState] = useState<VideoEditorState>(() => ({
    duration: 0,
    trimStart: firstVideo?.trimStart ?? 0,
    trimEnd: firstVideo?.trimEnd ?? 0,
    coverTime: firstVideo?.coverTime ?? null,
    soundEnabled: firstVideo?.soundEnabled ?? true,
  }));
  const [videoDirty, setVideoDirty] = useState(false);
  const [hasCustomCover, setHasCustomCover] = useState(
    firstVideo?.hasCustomCover ?? false
  );
  const [removeCustomCover, setRemoveCustomCover] = useState(false);
  const [videoPreviewPoster, setVideoPreviewPoster] = useState("");
  const [videoPreviewAspectRatio, setVideoPreviewAspectRatio] = useState(
    firstVideo?.aspectRatio ?? 16 / 9
  );
  const [videoPreviewError, setVideoPreviewError] = useState(false);
  const [videoSourceDimensions, setVideoSourceDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [videoCoverFile, setVideoCoverFile] = useState<File | null>(null);
  const [videoCoverFileUrl, setVideoCoverFileUrl] = useState("");
  const [videoCoverCropPreview, setVideoCoverCropPreview] = useState<{
    file: File;
    area: Area;
    url: string;
  } | null>(null);
  const [videoCoverCropPosition, setVideoCoverCropPosition] = useState({
    x: 0,
    y: 0,
  });
  const [videoCoverCropZoom, setVideoCoverCropZoom] = useState(1);
  const [videoCoverCropArea, setVideoCoverCropArea] = useState<Area | null>(
    null
  );
  const videoElementRef = useRef<HTMLVideoElement>(null);

  // Adjust editor state when the media set changes (new upload selection,
  // replacement media, switching edit modes, etc.) using the render-time
  // adjustment pattern so no cascading effects are needed.
  if (previousResetKey !== resetKey) {
    setPreviousResetKey(resetKey);
    setPreviousItemsLength(items.length);
    setActiveMediaIndex(0);
    setCropStates(
      items.map((item) =>
        cropStateFromInstruction(item.kind === "image" ? item.crop : null)
      )
    );
    setProfileGridCropStates(items.map(() => defaultImageCropState(VIDEO_COVER_ASPECT_RATIO)));
    setImagePreviewMode("feed");
    setMediaError(null);
    setVideoPreviewError(false);
    setVideoSourceDimensions(null);
    setVideoPreviewAspectRatio(firstVideo?.aspectRatio ?? 16 / 9);
    setVideoPreviewPoster("");
    setVideoState({
      duration: 0,
      trimStart: firstVideo?.trimStart ?? 0,
      trimEnd: firstVideo?.trimEnd ?? 0,
      coverTime: firstVideo?.coverTime ?? null,
      soundEnabled: firstVideo?.soundEnabled ?? true,
    });
    setVideoDirty(false);
    setHasCustomCover(firstVideo?.hasCustomCover ?? false);
    setRemoveCustomCover(false);
    setVideoCoverFile(null);
    setVideoCoverFileUrl("");
    setVideoCoverCropPreview(null);
    setVideoCoverCropPosition({ x: 0, y: 0 });
    setVideoCoverCropZoom(1);
    setVideoCoverCropArea(null);
  } else if (previousItemsLength !== items.length) {
    setPreviousItemsLength(items.length);
    setCropStates((current) =>
      items.map(
        (item, index) =>
          current[index] ??
          cropStateFromInstruction(item.kind === "image" ? item.crop : null)
      )
    );
    setProfileGridCropStates((current) =>
      items.map((_, index) => current[index] ?? defaultImageCropState(VIDEO_COVER_ASPECT_RATIO))
    );
    if (items.length === 0) setActiveMediaIndex(0);
    else if (activeMediaIndex >= items.length) {
      setActiveMediaIndex(items.length - 1);
    }
  }

  const activeItem = items[activeMediaIndex] ?? items[0] ?? null;
  const previewUrl = activeItem?.previewUrl ?? "";
  const activeCropState = cropStates[activeMediaIndex] ?? defaultImageCropState();
  const activeInitialCropArea =
    !activeCropState.dirty && activeCropState.initialArea
      ? activeCropState.initialArea
      : undefined;

  const videoDuration = videoState.duration;
  const videoTrimStart = videoState.trimStart;
  const videoTrimEnd = videoState.trimEnd;
  const videoCoverTime = videoState.coverTime ?? 0;
  const videoSoundEnabled = videoState.soundEnabled;

  // Keep the preview element's muted property in sync with the checkbox,
  // including when the element remounts or the source changes. The export
  // uses the same state (videoEdit.soundEnabled), so preview and final
  // video agree.
  useEffect(() => {
    const video = videoElementRef.current;
    if (video) {
      video.muted = !videoSoundEnabled;
    }
  }, [mediaKind, previewUrl, videoSoundEnabled]);

  useEffect(() => {
    if (!previewUrl || mediaKind !== "video") return;
    let cancelled = false;
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.crossOrigin = "anonymous";
    video.src = previewUrl;

    const handleLoadedMetadata = () => {
      if (cancelled) return;
      const duration =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : 0;
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width && height) {
        const sourceAspectRatio = width / height;
        setVideoPreviewAspectRatio(sourceAspectRatio);
        setVideoSourceDimensions({ width, height });
        if (sourceAspectRatio < 9 / 16 || sourceAspectRatio > 1.91) {
          setMediaError(VIDEO_RATIO_ERROR);
        } else {
          setMediaError((current) =>
            current === VIDEO_RATIO_ERROR ? null : current
          );
        }
      }
      if (duration > 0) {
        setVideoState((current) =>
          clampVideoStateForDuration(current, duration)
        );
      }
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.load();

    return () => {
      cancelled = true;
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeAttribute("src");
      video.load();
    };
  }, [mediaKind, previewUrl]);

  useEffect(() => {
    if (!previewUrl || mediaKind !== "video") return;
    let cancelled = false;
    let captured = false;
    let seekRequested = false;
    let posterUrl = "";
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.crossOrigin = "anonymous";
    video.playsInline = true;
    video.src = previewUrl;

    const captureFrame = () => {
      if (cancelled || captured || !video.videoWidth || !video.videoHeight) return;
      captured = true;
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 480 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        canvas.toBlob((blob) => {
          if (!blob || cancelled) return;
          posterUrl = URL.createObjectURL(blob);
          setVideoPreviewPoster(posterUrl);
        }, "image/jpeg", 0.82);
      } catch {
        // If the remote video cannot be drawn to a canvas, skip the frame
        // preview and keep the remaining controls usable.
        captured = false;
      }
    };

    const handleSeeked = () => captureFrame();
    const handleLoadedData = () => {
      if (!seekRequested) captureFrame();
    };
    const handleLoadedMetadata = () => {
      const duration =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : 0;
      const maxTime = duration > 0 ? Math.max(0, duration - 0.05) : 0;
      const target = Math.min(Math.max(0, videoCoverTime), maxTime);
      if (target > 0.001) {
        seekRequested = true;
        video.addEventListener("seeked", handleSeeked, { once: true });
        try {
          video.currentTime = target;
        } catch {
          seekRequested = false;
          captureFrame();
        }
      } else {
        video.addEventListener("loadeddata", handleLoadedData, { once: true });
      }
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata, {
      once: true,
    });
    if (video.readyState >= 1) handleLoadedMetadata();
    video.load();

    return () => {
      cancelled = true;
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("loadeddata", handleLoadedData);
      video.removeAttribute("src");
      video.load();
      if (posterUrl) URL.revokeObjectURL(posterUrl);
    };
  }, [mediaKind, previewUrl, videoCoverTime]);

  useEffect(() => {
    if (!videoCoverFileUrl) return;
    return () => URL.revokeObjectURL(videoCoverFileUrl);
  }, [videoCoverFileUrl]);

  useEffect(() => {
    let cancelled = false;
    let croppedUrl = "";
    if (!videoCoverFile || !videoCoverCropArea) return;
    void cropCoverImage(videoCoverFile, videoCoverCropArea)
      .then((croppedFile) => {
        croppedUrl = URL.createObjectURL(croppedFile);
        if (cancelled) URL.revokeObjectURL(croppedUrl);
        else
          setVideoCoverCropPreview({
            file: videoCoverFile,
            area: videoCoverCropArea,
            url: croppedUrl,
          });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (croppedUrl) URL.revokeObjectURL(croppedUrl);
    };
  }, [videoCoverFile, videoCoverCropArea]);

  useEffect(() => {
    if (mediaKind !== "video") return;
    const video = videoElementRef.current;
    if (!video) return;
    const start = videoTrimStart;
    const end = videoTrimEnd;
    if (end <= 0 || end <= start) return;
    let frame = 0;
    let active = false;

    const tick = () => {
      if (!active) return;
      if (video.currentTime >= end - 0.002) {
        try {
          video.currentTime = start;
        } catch {
          active = false;
          return;
        }
      } else if (video.currentTime < start - 0.002) {
        try {
          video.currentTime = start;
        } catch {
          active = false;
          return;
        }
      }
      if (!video.paused && !video.ended) {
        frame = requestAnimationFrame(tick);
      } else {
        active = false;
      }
    };
    const beginTick = () => {
      if (active) return;
      active = true;
      frame = requestAnimationFrame(tick);
    };
    const handlePlay = () => {
      if (video.currentTime < start - 0.002 || video.currentTime >= end - 0.002) {
        try {
          video.currentTime = start;
        } catch {
          // Ignore seek failures before the video is seekable.
        }
      }
      beginTick();
    };
    const handlePause = () => {
      active = false;
      cancelAnimationFrame(frame);
    };
    const handleSeeking = () => {
      // Native controls can seek outside the selected clip. Keep even manual
      // seeks inside the same range used by the trim preview and exporter.
      const latestAllowedTime = Math.max(start, end - 0.001);
      const boundedTime = clamp(video.currentTime, start, latestAllowedTime);
      if (Math.abs(video.currentTime - boundedTime) > 0.002) {
        try {
          video.currentTime = boundedTime;
        } catch {
          // The media may not be seekable yet; metadata loading will retry.
        }
      }
    };

    video.addEventListener("play", handlePlay);
    video.addEventListener("playing", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("ended", handlePause);
    video.addEventListener("seeking", handleSeeking);
    if (!video.paused) beginTick();

    return () => {
      active = false;
      cancelAnimationFrame(frame);
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("playing", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("ended", handlePause);
      video.removeEventListener("seeking", handleSeeking);
    };
  }, [mediaKind, previewUrl, videoTrimStart, videoTrimEnd]);

  const setActiveIndex = (index: number) => {
    if (index < 0 || index >= items.length) return;
    setActiveMediaIndex(index);
  };

  const updateActiveCrop = (
    updater: (current: ImageCropState) => ImageCropState
  ) => {
    setCropStates((current) =>
      current.map((crop, index) =>
        index === activeMediaIndex ? updater(crop) : crop
      )
    );
  };

  const updateActiveProfileGridCrop = (
    updater: (current: ImageCropState) => ImageCropState
  ) => {
    setProfileGridCropStates((current) =>
      current.map((crop, index) =>
        index === activeMediaIndex ? updater(crop) : crop
      )
    );
  };

  const changeCropAspect = (aspect: number) => {
    updateActiveCrop((crop) => ({
      ...crop,
      aspect,
      position: { x: 0, y: 0 },
      area: null,
      dirty: true,
    }));
  };

  const resetActiveCrop = () => {
    updateActiveCrop(() => ({ ...defaultImageCropState(), dirty: true }));
    setImagePreviewMode("feed");
  };

  const setCropPosition = (position: { x: number; y: number }) => {
    updateActiveCrop((crop) => ({
      ...crop,
      position,
      ...(imagePreviewMode === "profile-grid" ? { area: null } : {}),
    }));
  };

  const setCropZoom = (zoom: number) => {
    updateActiveCrop((crop) => ({
      ...crop,
      zoom,
      ...(imagePreviewMode === "profile-grid" ? { area: null } : {}),
    }));
  };

  const setCropZoomValue = (zoom: number) => {
    updateActiveCrop((crop) => ({
      ...crop,
      zoom,
      dirty: true,
      ...(imagePreviewMode === "profile-grid" ? { area: null } : {}),
    }));
  };

  const markCropInteraction = () => {
    updateActiveCrop((crop) => (crop.dirty ? crop : { ...crop, dirty: true }));
  };

  const handleCropComplete = (area: Area, userInitiated = false) => {
    const updateCrop = imagePreviewMode === "profile-grid"
      ? updateActiveProfileGridCrop
      : updateActiveCrop;
    updateCrop((crop) => {
      if (!userInitiated && !crop.dirty && crop.initialArea) return crop;
      return { ...crop, area, dirty: crop.dirty || userInitiated };
    });
  };

  const getCropInstructions = (): Array<CropInstruction | null> =>
    (imagePreviewMode === "profile-grid" ? profileGridCropStates : cropStates).map((crop) =>
      crop.area ? toCropInstruction(crop.area, crop.aspect) : null
    );
  const hasCropChanges = [...cropStates, ...profileGridCropStates].some((crop) => crop.dirty);

  const seekVideoPreview = (time: number, pause = true) => {
    const video = videoElementRef.current;
    if (!video) return;
    if (pause && !video.paused) video.pause();
    try {
      video.currentTime = time;
    } catch {
      // Ignore seek failures before metadata is available.
    }
  };

  const setVideoTrimStartValue = (value: number) => {
    const duration = videoState.duration;
    if (duration <= 0) return;
    const maxEnd = Math.max(floorVideoTime(duration), 0);
    const gap = Math.min(VIDEO_MIN_TRIM_DURATION, maxEnd);
    const nextStart = clamp(
      roundVideoTime(value),
      0,
      Math.max(0, videoState.trimEnd - gap)
    );
    setVideoState((current) => ({
      ...current,
      trimStart: nextStart,
    }));
    setVideoDirty(true);
    seekVideoPreview(nextStart);
  };

  const setVideoTrimEndValue = (value: number) => {
    const duration = videoState.duration;
    if (duration <= 0) return;
    const maxEnd = Math.max(floorVideoTime(duration), 0);
    const gap = Math.min(
      VIDEO_MIN_TRIM_DURATION,
      Math.max(0, maxEnd - videoState.trimStart)
    );
    const nextEnd = clamp(
      roundVideoTime(value),
      Math.min(maxEnd, videoState.trimStart + gap),
      maxEnd
    );
    setVideoState((current) => ({
      ...current,
      trimEnd: nextEnd,
    }));
    setVideoDirty(true);
    seekVideoPreview(Math.max(videoState.trimStart, nextEnd - 0.03));
  };

  const setVideoCoverTimeValue = (value: number) => {
    const nextCover = clamp(
      roundVideoTime(value),
      0,
      videoState.duration
    );
    setVideoState((current) => ({ ...current, coverTime: nextCover }));
    setVideoDirty(true);
  };

  const setVideoSoundEnabledValue = (enabled: boolean) => {
    setVideoState((current) => ({ ...current, soundEnabled: enabled }));
    setVideoDirty(true);
    // React's `muted` prop only sets the attribute (defaultMuted) and does
    // not reliably update the media property when toggled after load, so
    // sync the element property immediately or the preview keeps playing
    // sound after the checkbox is unchecked.
    if (videoElementRef.current) {
      videoElementRef.current.muted = !enabled;
    }
  };

  const selectVideoCoverFile = (file: File) => {
    const coverError = getPostMediaError(file);
    if (coverError || getPostMediaType(file) !== "image") {
      setMediaError(
        coverError || "Choose a JPG, PNG, or WebP cover image up to 10 MB."
      );
      return;
    }
    setMediaError(null);
    setVideoCoverFile(file);
    setVideoCoverFileUrl(URL.createObjectURL(file));
    setVideoCoverCropPosition({ x: 0, y: 0 });
    setVideoCoverCropZoom(1);
    setVideoCoverCropArea(null);
    setVideoCoverCropPreview(null);
    setRemoveCustomCover(false);
  };

  const clearVideoCoverFile = () => {
    setVideoCoverFile(null);
    setVideoCoverFileUrl("");
    setVideoCoverCropArea(null);
    setVideoCoverCropPreview(null);
    setVideoCoverCropPosition({ x: 0, y: 0 });
    setVideoCoverCropZoom(1);
  };

  const selectVideoCoverFrame = async (frameUrl: string) => {
    const response = await fetch(frameUrl);
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) {
      throw new Error("Could not prepare the selected cover frame.");
    }
    const file = new File(
      [blob],
      `${firstVideo?.name.replace(/\.[^.]+$/, "") || "video"}-cover.jpg`,
      { type: "image/jpeg" }
    );
    const bitmap = await createImageBitmap(file);
    const imageAspectRatio = bitmap.width / bitmap.height;
    const cropArea: Area = imageAspectRatio > VIDEO_COVER_ASPECT_RATIO
      ? {
          x: (bitmap.width - bitmap.height * VIDEO_COVER_ASPECT_RATIO) / 2,
          y: 0,
          width: bitmap.height * VIDEO_COVER_ASPECT_RATIO,
          height: bitmap.height,
        }
      : {
          x: 0,
          y: (bitmap.height - bitmap.width / VIDEO_COVER_ASPECT_RATIO) / 2,
          width: bitmap.width,
          height: bitmap.width / VIDEO_COVER_ASPECT_RATIO,
        };
    bitmap.close();
    setVideoCoverFile(file);
    setVideoCoverFileUrl(URL.createObjectURL(file));
    setVideoCoverCropPosition({ x: 0, y: 0 });
    setVideoCoverCropZoom(1);
    setVideoCoverCropArea(cropArea);
    setVideoCoverCropPreview(null);
    setRemoveCustomCover(false);
    setVideoDirty(true);
  };

  const keepExistingCover = () => {
    setRemoveCustomCover(false);
  };

  const videoCoverCroppedUrl =
    videoCoverCropPreview?.file === videoCoverFile &&
    videoCoverCropPreview.area === videoCoverCropArea
      ? videoCoverCropPreview.url
      : "";
  const customCoverUrl = firstVideo?.customCoverUrl ?? "";
  const hasExistingCustomCover = hasCustomCover && Boolean(customCoverUrl);
  const showingExistingCustomCover =
    hasExistingCustomCover && !removeCustomCover && !videoCoverFile;
  const coverPreviewUrl =
    videoCoverCroppedUrl ||
    videoCoverFileUrl ||
    (showingExistingCustomCover ? customCoverUrl : videoPreviewPoster);

  const getVideoEditPayload = (): VideoEditPayload | null => {
    if (
      mediaKind !== "video" ||
      videoState.duration <= 0 ||
      videoState.coverTime === null
    ) {
      return null;
    }
    if (videoState.trimStart >= videoState.trimEnd) return null;
    return {
      trimStart: roundVideoTime(videoState.trimStart),
      trimEnd: roundVideoTime(videoState.trimEnd),
      coverTime: roundVideoTime(videoState.coverTime),
      soundEnabled: videoState.soundEnabled,
    };
  };

  const getVideoValidationError = (requireLoaded: boolean): string | null => {
    if (mediaKind !== "video") return null;
    if (videoState.duration <= 0) {
      return requireLoaded
        ? "Wait for the video preview to finish loading."
        : null;
    }
    const { trimStart, trimEnd, coverTime } = videoState;
    if (
      coverTime === null ||
      trimStart >= trimEnd ||
      trimEnd > videoState.duration + 0.001 ||
      coverTime < -0.001 ||
      coverTime > videoState.duration + 0.001
    ) {
      return "Choose a valid trim range and cover frame.";
    }
    if (videoCoverFile && !videoCoverCropArea) {
      return "Adjust the cover image crop before saving.";
    }
    return null;
  };

  const getCroppedCoverFile = async (): Promise<File | undefined> => {
    if (
      mediaKind !== "video" ||
      !videoCoverFile ||
      !videoCoverCropArea
    ) {
      return undefined;
    }
    return cropCoverImage(videoCoverFile, videoCoverCropArea);
  };

  return {
    items,
    mediaKind,
    isMultiImage,
    activeMediaIndex,
    activeItem,
    previewUrl,
    setActiveIndex,
    mediaError,
    setMediaError,

    cropStates,
    activeCropState,
    activeProfileGridCropArea: profileGridCropStates[activeMediaIndex]?.area ?? null,
    activeCropAspect: activeCropState.aspect,
    activeCropPosition: activeCropState.position,
    activeCropZoom: activeCropState.zoom,
    activeInitialCropArea,
    imagePreviewMode,
    setImagePreviewMode,
    changeCropAspect,
    resetActiveCrop,
    setCropPosition,
    setCropZoom,
    setCropZoomValue,
    markCropInteraction,
    handleCropComplete,
    getCropInstructions,
    hasCropChanges,

    videoElementRef,
    videoDuration,
    videoTrimStart,
    videoTrimEnd,
    videoCoverTime,
    videoSoundEnabled,
    videoDirty,
    videoPreviewPoster,
    videoPreviewAspectRatio,
    videoPreviewError,
    setVideoPreviewError,
    videoSourceDimensions,
    setVideoTrimStartValue,
    setVideoTrimEndValue,
    setVideoCoverTimeValue,
    setVideoSoundEnabledValue,
    videoCoverFile,
    videoCoverFileUrl,
    videoCoverCroppedUrl,
    videoCoverCropPosition,
    videoCoverCropZoom,
    videoCoverCropArea,
    setVideoCoverCropPosition,
    setVideoCoverCropZoom,
    setVideoCoverCropArea,
    selectVideoCoverFile,
    clearVideoCoverFile,
    hasExistingCustomCover,
    customCoverUrl,
    removeCustomCover,
    selectVideoCoverFrame,
    keepExistingCover,
    coverPreviewUrl,
    getVideoEditPayload,
    getVideoValidationError,
    getCroppedCoverFile,
    seekVideoPreview,
  };
}

export type PostMediaEditorController = ReturnType<typeof usePostMediaEditor>;
