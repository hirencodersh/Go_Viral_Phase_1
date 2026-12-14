import { useCallback, useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import EmojiPicker from "emoji-picker-react";
import { Smile, X } from "lucide-react";
import Cropper, { type Area } from "react-easy-crop";
import {
  POST_CAPTION_MAX_LENGTH,
  postsApi,
  type Post,
  type CropInstruction,
} from "../posts.api";
import { getPostMediaError, getPostMediaType, POST_MEDIA_ACCEPT } from "../postMedia";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useBodyScrollLock } from "../../../hooks/useBodyScrollLock";

interface Props {
  onClose: () => void;
  onCreated: (post: Post) => void;
}

interface ImageCropState {
  aspect: number;
  position: { x: number; y: number };
  zoom: number;
  area: Area | null;
}

const VIDEO_RATIO_ERROR = "Please upload a video between landscape 1.91:1 and vertical 9:16";

const defaultImageCropState = (): ImageCropState => ({
  aspect: 4 / 5,
  position: { x: 0, y: 0 },
  zoom: 1,
  area: null,
});

export function CreatePostModal({ onClose, onCreated }: Props) {
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [videoPreviewPoster, setVideoPreviewPoster] = useState("");
  const [videoPreviewAspectRatio, setVideoPreviewAspectRatio] = useState(16 / 9);
  const [videoPreviewError, setVideoPreviewError] = useState(false);
  const [videoPreviewMode, setVideoPreviewMode] = useState<"feed" | "profile-grid">("feed");
  const [videoSourceDimensions, setVideoSourceDimensions] = useState<{ width: number; height: number } | null>(null);
  const [videoCropMediaDimensions, setVideoCropMediaDimensions] = useState<{ width: number; height: number } | null>(null);
  const [videoCropAspect, setVideoCropAspect] = useState(4 / 5);
  const [videoCropPosition, setVideoCropPosition] = useState({ x: 0, y: 0 });
  const [videoCropZoom, setVideoCropZoom] = useState(1);
  const [videoCropArea, setVideoCropArea] = useState<Area | null>(null);
  const [caption, setCaption] = useState("");
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [cropAspect, setCropAspect] = useState(4 / 5);
  const [cropPosition, setCropPosition] = useState({ x: 0, y: 0 });
  const [cropZoom, setCropZoom] = useState(1);
  const [cropArea, setCropArea] = useState<Area | null>(null);
  const [multiImageCrops, setMultiImageCrops] = useState<ImageCropState[]>([]);
  const [imagePreviewMode, setImagePreviewMode] = useState<"feed" | "profile-grid">("feed");
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const mediaKind = mediaFiles[0] ? getPostMediaType(mediaFiles[0]) : null;
  const isMultiImage = mediaKind === "image" && mediaFiles.length > 1;
  const media = mediaFiles[activeMediaIndex] ?? mediaFiles[0] ?? null;
  const previewUrl = previewUrls[activeMediaIndex] ?? previewUrls[0] ?? "";
  const activeMultiCrop = multiImageCrops[activeMediaIndex] ?? defaultImageCropState();
  const activeCropAspect = isMultiImage ? activeMultiCrop.aspect : cropAspect;
  const activeCropPosition = isMultiImage ? activeMultiCrop.position : cropPosition;
  const activeCropZoom = isMultiImage ? activeMultiCrop.zoom : cropZoom;
  const captionInputRef = useRef<HTMLTextAreaElement>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const detectedHashtags = Array.from(
    caption.matchAll(/(^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu),
  ).reduce<string[]>((tags, match) => {
    const tag = match[2];
    if (!tags.some((existing) => existing.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      tags.push(tag);
    }
    return tags;
  }, []);
  useBodyScrollLock();

  const updateActiveMultiCrop = (update: Partial<ImageCropState>) => {
    setMultiImageCrops((current) => current.map((crop, index) =>
      index === activeMediaIndex ? { ...crop, ...update } : crop
    ));
  };

  const changeCropAspect = (aspect: number) => {
    if (isMultiImage) {
      updateActiveMultiCrop({ aspect, position: { x: 0, y: 0 }, area: null });
      return;
    }
    setCropAspect(aspect);
    setCropPosition({ x: 0, y: 0 });
    setCropArea(null);
  };

  const closeModal = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    return () => previewUrls.forEach((url) => URL.revokeObjectURL(url));
  }, [previewUrls]);

  useEffect(() => {
    if (!previewUrl || mediaKind !== "video") {
      setVideoPreviewPoster("");
      return;
    }

    let cancelled = false;
    let posterUrl = "";
    let captured = false;
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.src = previewUrl;
    const captureFrame = () => {
      if (captured || !video.videoWidth || !video.videoHeight) return;
      captured = true;
      const sourceAspectRatio = video.videoWidth / video.videoHeight;
      if (sourceAspectRatio < 9 / 16 || sourceAspectRatio > 1.91) {
        setMediaError(VIDEO_RATIO_ERROR);
      } else {
        setMediaError((current) => current === VIDEO_RATIO_ERROR ? null : current);
      }
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 480 / video.videoWidth);
      setVideoPreviewAspectRatio(video.videoWidth / video.videoHeight);
      setVideoSourceDimensions({ width: video.videoWidth, height: video.videoHeight });
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob || cancelled) return;
        posterUrl = URL.createObjectURL(blob);
        setVideoPreviewPoster(posterUrl);
      }, "image/jpeg", 0.82);
    };
    const seekToPreviewFrame = () => {
      if (video.videoWidth && video.videoHeight) {
        const sourceAspectRatio = video.videoWidth / video.videoHeight;
        setVideoSourceDimensions({ width: video.videoWidth, height: video.videoHeight });
        if (sourceAspectRatio < 9 / 16 || sourceAspectRatio > 1.91) {
          setMediaError(VIDEO_RATIO_ERROR);
        } else {
          setMediaError((current) => current === VIDEO_RATIO_ERROR ? null : current);
        }
      }
      if (Number.isFinite(video.duration) && video.duration > 0.2) {
        video.addEventListener("seeked", captureFrame, { once: true });
        try {
          video.currentTime = Math.min(1, video.duration * 0.1);
        } catch {
          video.removeEventListener("seeked", captureFrame);
          video.addEventListener("loadeddata", captureFrame, { once: true });
        }
      } else {
        video.addEventListener("loadeddata", captureFrame, { once: true });
      }
    };
    video.addEventListener("loadedmetadata", seekToPreviewFrame, { once: true });
    video.load();

    return () => {
      cancelled = true;
      video.removeEventListener("loadeddata", captureFrame);
      video.removeAttribute("src");
      video.load();
      if (posterUrl) URL.revokeObjectURL(posterUrl);
    };
  }, [mediaKind, previewUrl]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) closeModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, closeModal]);

  const handleMediaChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    setMediaError(null);
    if (selectedFiles.length === 0) {
      setMediaFiles([]);
      setPreviewUrls([]);
      setMultiImageCrops([]);
      return;
    }
    if (selectedFiles.length > 5) {
      setMediaError("A post can contain a maximum of 5 images. Remove some files and try again.");
      event.target.value = "";
      return;
    }
    const errors = selectedFiles.map(getPostMediaError).filter((error): error is string => Boolean(error));
    const selectedKinds = selectedFiles.map(getPostMediaType);
    if (errors.length || selectedKinds.some((kind) => !kind) || new Set(selectedKinds).size > 1 || (selectedFiles.length > 1 && selectedKinds[0] !== "image")) {
      setMediaError(errors[0] || "Choose one video or up to 5 images of the same type.");
      event.target.value = "";
      return;
    }
    setMediaFiles(selectedFiles);
    setPreviewUrls(selectedFiles.map((file) => URL.createObjectURL(file)));
    setMultiImageCrops(selectedFiles.map(() => defaultImageCropState()));
    setActiveMediaIndex(0);
    setImagePreviewMode("feed");
    setVideoPreviewMode("feed");
    setVideoPreviewAspectRatio(16 / 9);
    setVideoPreviewError(false);
    setVideoSourceDimensions(null);
    setVideoCropMediaDimensions(null);
    setVideoCropAspect(4 / 5);
    setVideoCropPosition({ x: 0, y: 0 });
    setVideoCropZoom(1);
    setVideoCropArea(null);
    setCropAspect(4 / 5);
    setCropPosition({ x: 0, y: 0 });
    setCropZoom(1);
    setCropArea(null);
  };

  const handleReplaceImage = (event: ChangeEvent<HTMLInputElement>) => {
    const replacement = event.target.files?.[0];
    event.target.value = "";
    if (!replacement) return;

    const mediaError = getPostMediaError(replacement);
    if (mediaError) {
      setMediaError(mediaError);
      return;
    }
    if (getPostMediaType(replacement) !== "image") {
      setMediaError("Replace this image with a JPG, PNG, or WebP photo.");
      return;
    }

    setMediaError(null);
    setError(null);
    setMediaFiles((current) => current.map((file, index) => index === activeMediaIndex ? replacement : file));
    setPreviewUrls((current) => current.map((url, index) => {
      if (index !== activeMediaIndex) return url;
      URL.revokeObjectURL(url);
      return URL.createObjectURL(replacement);
    }));
    setMultiImageCrops((current) => current.map((crop, index) =>
      index === activeMediaIndex ? defaultImageCropState() : crop
    ));
    setCropPosition({ x: 0, y: 0 });
    setCropZoom(1);
    setCropArea(null);
    setImagePreviewMode("feed");
  };

  const handleCaptionChange = (value: string) => {
    if (value.length > POST_CAPTION_MAX_LENGTH) {
      setCaption(value.slice(0, POST_CAPTION_MAX_LENGTH));
      setCaptionError(
        `Caption is limited to ${POST_CAPTION_MAX_LENGTH} characters. Extra characters were removed.`
      );
      return;
    }

    setCaption(value);
    setCaptionError(null);
  };

  const addEmoji = (emoji: string) => {
    const input = captionInputRef.current;
    const start = input?.selectionStart ?? caption.length;
    const end = input?.selectionEnd ?? caption.length;
    const nextCaption =
      caption.slice(0, start) + emoji + caption.slice(end);

    if (nextCaption.length > POST_CAPTION_MAX_LENGTH) {
      setCaptionError(
        `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters. Emoji was not added.`
      );
      return;
    }

    setCaption(nextCaption);
    setCaptionError(null);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const nextMediaError = mediaFiles.length ? mediaError : "Choose a photo or video to upload.";
    const nextCaptionError = !caption.trim()
      ? null
      : caption.length > POST_CAPTION_MAX_LENGTH
        ? `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters.`
        : null;
    setMediaError(nextMediaError);
    setCaptionError(nextCaptionError);

    if (mediaFiles.length === 0 || nextMediaError || nextCaptionError) return;
    setIsSubmitting(true);
    setUploadProgress(0);
    try {
      const post = await postsApi.createPost(
        {
          media: mediaFiles,
          caption: caption.trim(),
          copyrightConfirmed: true,
          crop: mediaKind === "image" && mediaFiles.length === 1 && cropArea ? {
            x: cropArea.x,
            y: cropArea.y,
            width: cropArea.width,
            height: cropArea.height,
            aspectRatio: cropAspect,
          } satisfies CropInstruction : mediaKind === "video" && videoCropArea && !videoPreviewError ? {
            x: videoCropArea.x * (videoSourceDimensions && videoCropMediaDimensions ? videoSourceDimensions.width / videoCropMediaDimensions.width : 1),
            y: videoCropArea.y * (videoSourceDimensions && videoCropMediaDimensions ? videoSourceDimensions.height / videoCropMediaDimensions.height : 1),
            width: videoCropArea.width * (videoSourceDimensions && videoCropMediaDimensions ? videoSourceDimensions.width / videoCropMediaDimensions.width : 1),
            height: videoCropArea.height * (videoSourceDimensions && videoCropMediaDimensions ? videoSourceDimensions.height / videoCropMediaDimensions.height : 1),
            aspectRatio: videoCropAspect,
          } satisfies CropInstruction : undefined,
          mediaCrops: isMultiImage ? multiImageCrops.map((crop) => crop.area ? {
            x: crop.area.x,
            y: crop.area.y,
            width: crop.area.width,
            height: crop.area.height,
            aspectRatio: crop.aspect,
          } satisfies CropInstruction : undefined) : undefined,
        },
        setUploadProgress
      );
      onCreated(post);
      onClose();
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="create-post-backdrop"
      role="presentation"
      onMouseDown={() => {
        if (!isSubmitting) closeModal();
      }}
    >
      <section
        className="create-post-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-post-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="create-post-header">
          <div>
            <span className="eyebrow">Share with the community</span>
            <h2 id="create-post-title">Create a post</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close create post"
            onClick={closeModal}
            disabled={isSubmitting}
          >
            <X aria-hidden="true" />
          </button>
        </header>

        <form className="create-post-form" onSubmit={submit} noValidate>
          <label className="field-group">
            <span className="field-label">Photo or video</span>
            <input
              className="field-control create-post-file"
              type="file"
              accept={POST_MEDIA_ACCEPT}
              multiple
              onChange={handleMediaChange}
              required
              disabled={isSubmitting}
              aria-invalid={Boolean(mediaError)}
              aria-describedby={mediaError ? "post-media-error" : "post-media-help"}
            />
            <span className="create-post-help" id="post-media-help">
              JPG, PNG, or WebP · up to 10 MB each, up to 5 images. MP4 or MOV · up to 500 MB.
            </span>
            {mediaError && (
              <span className="field-error" id="post-media-error" role="alert">
                {mediaError}
              </span>
            )}
          </label>
          <input
            ref={replaceImageInputRef}
            className="visually-hidden"
            type="file"
            accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
            onChange={handleReplaceImage}
            tabIndex={-1}
            aria-label={`Choose replacement for image ${activeMediaIndex + 1}`}
          />

          {previewUrl && media && (
            mediaKind === "video" ? (
              <div className="create-post-video-upload-preview">
                <div className="post-crop-editor">
                  <div className="post-crop-ratios" role="group" aria-label="Video crop ratio">
                    {([{ label: "1:1", ratio: 1 }, { label: "4:5", ratio: 4 / 5 }, { label: "1.91:1", ratio: 1.91 }]).map((option) => (
                      <button
                        key={option.label}
                        className={videoCropAspect === option.ratio ? "selected" : ""}
                        type="button"
                        aria-pressed={videoCropAspect === option.ratio}
                        onClick={() => {
                          setVideoCropAspect(option.ratio);
                          setVideoCropPosition({ x: 0, y: 0 });
                          setVideoCropZoom(1);
                          setVideoCropArea(null);
                        }}
                      >
                        {option.label}{option.ratio === 4 / 5 ? " · Default" : ""}
                      </button>
                    ))}
                  </div>
                  <div className="post-crop-live-model" aria-live="polite">
                    <span className="field-label">{videoPreviewMode === "feed" ? "Feed video preview" : "Profile grid video preview"}</span>
                    <div
                      className={`post-crop-stage video-crop-stage${videoPreviewMode === "profile-grid" ? " post-crop-stage-grid" : ""}`}
                      style={{
                        aspectRatio: videoPreviewMode === "profile-grid" ? "3 / 4" : videoCropAspect,
                        width: videoPreviewMode === "profile-grid"
                          ? "min(100%, 315px, calc(54dvh * 0.75))"
                          : `min(100%, 500px, calc(54dvh * ${videoCropAspect}))`,
                      }}
                    >
                      {videoPreviewError && !videoPreviewPoster ? (
                        <div className="upload-video-preview-fallback" role="status">
                          This codec can’t preview in your browser. It will be converted for playback after upload.
                        </div>
                      ) : (
                        <Cropper
                          {...(videoPreviewError ? { image: videoPreviewPoster } : { video: previewUrl })}
                          crop={videoCropPosition}
                          zoom={videoCropZoom}
                          aspect={videoPreviewMode === "profile-grid" ? 3 / 4 : videoCropAspect}
                          mediaProps={videoPreviewError ? {} : {
                            controls: true,
                            playsInline: true,
                            muted: true,
                            preload: "metadata",
                            poster: videoPreviewPoster || undefined,
                            onError: () => setVideoPreviewError(true),
                            onCanPlay: () => setVideoPreviewError(false),
                          }}
                          onCropChange={(position) => {
                            setVideoCropPosition(position);
                          }}
                          onZoomChange={(zoom) => {
                            setVideoCropZoom(zoom);
                          }}
                          onCropComplete={(_, area) => {
                            if (!videoPreviewError && videoPreviewMode === "feed") setVideoCropArea(area);
                          }}
                          onMediaLoaded={(size) => setVideoCropMediaDimensions({ width: size.naturalWidth, height: size.naturalHeight })}
                          restrictPosition
                        />
                      )}
                    </div>
                  </div>
                  <label className="post-crop-zoom">
                    Zoom <input type="range" min={1} max={3} step={0.01} value={videoCropZoom} onChange={(event) => setVideoCropZoom(Number(event.target.value))} />
                  </label>
                </div>
                <div className="post-crop-previews" role="group" aria-label="Choose video preview">
                  {([
                    { label: "Feed", detail: "Full video", mode: "feed" },
                    { label: "Profile grid", detail: "3:4 grid crop", mode: "profile-grid" },
                  ] as const).map((preview) => (
                    <button
                      key={preview.mode}
                      className={`post-crop-preview${videoPreviewMode === preview.mode ? " selected" : ""}`}
                      type="button"
                      aria-pressed={videoPreviewMode === preview.mode}
                      aria-label={`${preview.label}: ${preview.detail}`}
                      onClick={() => setVideoPreviewMode(preview.mode)}
                    >
                      <span>{preview.label}</span>
                      <span
                        className="post-crop-preview-image"
                        style={{ aspectRatio: preview.mode === "profile-grid" ? "3 / 4" : String(videoPreviewAspectRatio) }}
                      >
                        {videoPreviewPoster ? (
                          <img src={videoPreviewPoster} alt="" style={{ transform: `scale(${videoCropZoom})` }} />
                        ) : (
                          <span className="video-preview-placeholder" aria-hidden="true">▶</span>
                        )}
                      </span>
                      <span className="post-crop-preview-detail">{preview.detail}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : mediaKind === "image" ? (
              <div className="post-crop-editor">
                <div className="post-crop-ratios" role="group" aria-label="Photo crop ratio">
                  {([{ label: "1:1", ratio: 1 }, { label: "4:5", ratio: 4 / 5 }, { label: "1.91:1", ratio: 1.91 }]).map((option) => (
                    <button key={option.label} className={activeCropAspect === option.ratio ? "selected" : ""} type="button" onClick={() => changeCropAspect(option.ratio)}>
                      {option.label}{option.ratio === 4 / 5 ? " · Default" : ""}
                    </button>
                  ))}
                </div>
                <div className="post-crop-live-model" aria-live="polite">
                  <span className="field-label">{imagePreviewMode === "feed" ? "Feed preview" : "Profile grid preview"}{isMultiImage ? ` · Image ${activeMediaIndex + 1} of ${mediaFiles.length}` : ""}</span>
                  <div
                    className={`post-crop-stage${imagePreviewMode === "profile-grid" ? " post-crop-stage-grid" : ""}`}
                    style={{ aspectRatio: imagePreviewMode === "profile-grid" ? "3 / 4" : `${activeCropAspect}` }}
                    aria-label={imagePreviewMode === "profile-grid" ? "3 by 4 profile grid crop" : "Feed image crop"}
                  >
                    <Cropper
                      image={previewUrl}
                      crop={activeCropPosition}
                      zoom={activeCropZoom}
                      aspect={imagePreviewMode === "profile-grid" ? 3 / 4 : activeCropAspect}
                      onCropChange={(position) => {
                        if (isMultiImage) updateActiveMultiCrop({ position, ...(imagePreviewMode === "profile-grid" ? { area: null } : {}) });
                        else {
                          setCropPosition(position);
                          if (imagePreviewMode === "profile-grid") setCropArea(null);
                        }
                      }}
                      onZoomChange={(zoom) => {
                        if (isMultiImage) updateActiveMultiCrop({ zoom, ...(imagePreviewMode === "profile-grid" ? { area: null } : {}) });
                        else {
                          setCropZoom(zoom);
                          if (imagePreviewMode === "profile-grid") setCropArea(null);
                        }
                      }}
                      onCropComplete={(_, area) => {
                        if (imagePreviewMode !== "feed") return;
                        if (isMultiImage) updateActiveMultiCrop({ area });
                        else setCropArea(area);
                      }}
                      restrictPosition
                    />
                  </div>
                </div>
                <label className="post-crop-zoom">
                  Zoom <input type="range" min={1} max={3} step={0.01} value={activeCropZoom} onChange={(event) => isMultiImage ? updateActiveMultiCrop({ zoom: Number(event.target.value) }) : setCropZoom(Number(event.target.value))} />
                </label>
                {isMultiImage && (
                  <>
                    <p className="multi-image-selection-summary" role="status">
                      {mediaFiles.length} of 5 images selected · Image {activeMediaIndex + 1} of {mediaFiles.length} · {activeCropAspect === 1 ? "1:1" : activeCropAspect === 4 / 5 ? "4:5" : "1.91:1"} feed crop
                    </p>
                    <div className="multi-image-thumbnails" role="group" aria-label="Choose image to edit and preview">
                      {previewUrls.map((url, index) => (
                        <button
                          key={`${mediaFiles[index].name}-${index}`}
                          className={activeMediaIndex === index ? "selected" : ""}
                          type="button"
                          aria-label={`Edit image ${index + 1}: ${mediaFiles[index].name}`}
                          title={`${index + 1}. ${mediaFiles[index].name}`}
                          aria-pressed={activeMediaIndex === index}
                          onClick={() => setActiveMediaIndex(index)}
                        >
                          <img src={url} alt="" />
                          <span>{index + 1}</span>
                          <small>{mediaFiles[index].name}</small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="post-crop-previews" role="group" aria-label="Choose live post preview">
                  {([
                    { label: "Feed", detail: `${activeCropAspect === 1 ? "1:1" : activeCropAspect === 4 / 5 ? "4:5" : "1.91:1"} post crop`, mode: "feed", ratio: activeCropAspect },
                    { label: "Profile grid", detail: "3:4 thumbnail", mode: "profile-grid", ratio: 3 / 4 },
                  ] as const).map((preview) => (
                    <button
                      key={preview.mode}
                      className={`post-crop-preview${imagePreviewMode === preview.mode ? " selected" : ""}`}
                      type="button"
                      aria-pressed={imagePreviewMode === preview.mode}
                      onClick={() => setImagePreviewMode(preview.mode)}
                    >
                      <span>{preview.label}</span>
                      <span className="post-crop-preview-image" style={{ aspectRatio: `${preview.ratio}` }}>
                        <img src={previewUrl} alt="" />
                      </span>
                      <span className="post-crop-preview-detail">{preview.detail}</span>
                    </button>
                  ))}
                </div>
                <button
                  className="button button-secondary replace-post-image"
                  type="button"
                  onClick={() => replaceImageInputRef.current?.click()}
                  disabled={isSubmitting}
                >
                  Replace image {activeMediaIndex + 1}
                </button>
                <p className="create-post-help">Select an image to edit its crop. Choose Feed or Profile grid to switch the live preview; profile thumbnails use a 3:4 crop.</p>
              </div>
            ) : null
          )}

          <div className="field-group">
            <div className="caption-field-heading">
              <span className="field-label">Caption (optional)</span>
              <button
                className="emoji-picker-toggle"
                type="button"
                aria-expanded={emojiPickerOpen}
                aria-label={emojiPickerOpen ? "Close emoji picker" : "Open emoji picker"}
                onClick={() => setEmojiPickerOpen((open) => !open)}
                disabled={isSubmitting}
              >
                <Smile aria-hidden="true" />
                <span>Emoji</span>
              </button>
            </div>
            {emojiPickerOpen && (
              <div className="emoji-picker-container">
                <div className="emoji-picker-header">
                  <span>Choose an emoji</span>
                  <button
                    className="emoji-picker-close"
                    type="button"
                    aria-label="Close emoji picker"
                    onClick={() => setEmojiPickerOpen(false)}
                    disabled={isSubmitting}
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
                <EmojiPicker
                  onEmojiClick={(emojiData) => addEmoji(emojiData.emoji)}
                  theme="light"
                  width="100%"
                  height={340}
                  searchPlaceholder="Search all emojis"
                />
              </div>
            )}
            <textarea
              className="field-control create-post-caption"
              ref={captionInputRef}
              value={caption}
              onChange={(event) => handleCaptionChange(event.target.value)}
              placeholder="Tell people about your photo or video"
              disabled={isSubmitting}
              aria-invalid={Boolean(captionError)}
              aria-describedby={captionError ? "post-caption-error" : "post-caption-counter"}
            />
            {captionError && (
              <span className="field-error" id="post-caption-error" role="alert">
                {captionError}
              </span>
            )}
            <span className="create-post-counter" id="post-caption-counter">
              {caption.length}/{POST_CAPTION_MAX_LENGTH}
            </span>
          </div>

          {detectedHashtags.length > 0 && (
            <div className="create-post-help" aria-label="Detected hashtags">
              Hashtags: {detectedHashtags.map((tag) => `#${tag}`).join(" ")}
            </div>
          )}

          {error && (
            <div className="form-alert" role="alert">
              {error}
            </div>
          )}

          {isSubmitting && (
            <div
              className="upload-progress"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={uploadProgress}
            >
              <span style={{ width: `${uploadProgress}%` }} />
            </div>
          )}

          <div className="create-post-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={closeModal}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              type="submit"
              disabled={isSubmitting || !mediaFiles.length || (mediaKind === "image" && mediaFiles.length === 1 && !cropArea) || (mediaKind === "video" && !videoPreviewError && !videoCropArea)}
            >
              {isSubmitting ? (uploadProgress >= 100 ? "Creating your post…" : "Uploading…") : "Publish post"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
