import { useCallback, useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import EmojiPicker from "emoji-picker-react";
import { Smile, X } from "lucide-react";
import Cropper, { type Area } from "react-easy-crop";
import {
  POST_CAPTION_MAX_LENGTH,
  postsApi,
  type Post,
  type CropInstruction,
  PostProcessingError,
  PostProcessingTimeoutError,
} from "../posts.api";
import { getPostMediaError, POST_MEDIA_ACCEPT } from "../postMedia";
import { getApiErrorMessage } from "../../auth/auth.api";
import { VideoPlayer } from "./VideoPlayer";

interface Props {
  onClose: () => void;
  onCreated: (post: Post) => void;
}

export function CreatePostModal({ onClose, onCreated }: Props) {
  const [media, setMedia] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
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
  const [sourceDimensions, setSourceDimensions] = useState<{ width: number; height: number } | null>(null);
  const [failedPostId, setFailedPostId] = useState<string | null>(null);
  const [pendingPostId, setPendingPostId] = useState<string | null>(null);
  const [pendingProcessingStatus, setPendingProcessingStatus] = useState<string | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const captionInputRef = useRef<HTMLTextAreaElement>(null);
  const detectedHashtags = Array.from(
    caption.matchAll(/(^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu),
  ).reduce<string[]>((tags, match) => {
    const tag = match[2];
    if (!tags.some((existing) => existing.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      tags.push(tag);
    }
    return tags;
  }, []);
  const cropPreviewPosition = sourceDimensions && cropArea
    ? `${Math.max(0, Math.min(100, (cropArea.x / Math.max(1, sourceDimensions.width - cropArea.width)) * 100))}% ${Math.max(0, Math.min(100, (cropArea.y / Math.max(1, sourceDimensions.height - cropArea.height)) * 100))}%`
    : "50% 50%";

  const discardFailedPost = useCallback(() => {
    if (failedPostId) void postsApi.deletePost(failedPostId).catch(() => undefined);
  }, [failedPostId]);
  const closeModal = useCallback(() => {
    discardFailedPost();
    onClose();
  }, [discardFailedPost, onClose]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) closeModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, closeModal]);

  const handleMediaChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    setMediaError(null);
    if (!selected) {
      discardFailedPost();
      setMedia(null);
      setPreviewUrl("");
      return;
    }
    const mediaError = getPostMediaError(selected);
    if (mediaError) {
      setMedia(null);
      setPreviewUrl("");
      setMediaError(mediaError);
      event.target.value = "";
      return;
    }
    discardFailedPost();
    setMedia(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setCropAspect(4 / 5);
    setCropPosition({ x: 0, y: 0 });
    setCropZoom(1);
    setCropArea(null);
    setSourceDimensions(null);
    setFailedPostId(null);
    setPendingPostId(null);
    setPendingProcessingStatus(null);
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

    const nextMediaError = media ? null : "Choose a photo or video to upload.";
    const nextCaptionError = !caption.trim()
      ? null
      : caption.length > POST_CAPTION_MAX_LENGTH
        ? `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters.`
        : null;
    setMediaError(nextMediaError);
    setCaptionError(nextCaptionError);

    if (!media || nextCaptionError) return;
    setIsSubmitting(true);
    setUploadProgress(0);
    try {
      const post = await postsApi.createPost(
        {
          media,
          caption: caption.trim(),
          copyrightConfirmed: true,
          crop: media.type.startsWith("image/") && cropArea ? {
            x: cropArea.x,
            y: cropArea.y,
            width: cropArea.width,
            height: cropArea.height,
            aspectRatio: cropAspect,
          } satisfies CropInstruction : undefined,
        },
        setUploadProgress
      );
      onCreated(post);
      onClose();
    } catch (caught) {
      if (caught instanceof PostProcessingError) {
        setFailedPostId(caught.postId);
        setPendingPostId(null);
        setPendingProcessingStatus(null);
      }
      if (caught instanceof PostProcessingTimeoutError) {
        setPendingPostId(caught.postId);
        setPendingProcessingStatus(caught.processingStatus);
        setFailedPostId(null);
      }
      setError(getApiErrorMessage(caught));
    } finally {
      setIsSubmitting(false);
    }
  };

  const retryProcessing = async (postId = failedPostId) => {
    if (!postId || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const post = await postsApi.retryProcessing(postId);
      onCreated(post);
      onClose();
    } catch (caught) {
      if (caught instanceof PostProcessingError) {
        setFailedPostId(caught.postId);
        setPendingPostId(null);
        setPendingProcessingStatus(null);
      }
      if (caught instanceof PostProcessingTimeoutError) {
        setPendingPostId(caught.postId);
        setPendingProcessingStatus(caught.processingStatus);
        setFailedPostId(null);
      }
      setError(getApiErrorMessage(caught));
    } finally {
      setIsSubmitting(false);
    }
  };

  const checkProcessing = async () => {
    if (!pendingPostId || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const post = await postsApi.checkProcessing(pendingPostId);
      onCreated(post);
      onClose();
    } catch (caught) {
      if (caught instanceof PostProcessingError) {
        setFailedPostId(caught.postId);
        setPendingPostId(null);
        setPendingProcessingStatus(null);
      } else if (caught instanceof PostProcessingTimeoutError) {
        setPendingPostId(caught.postId);
        setPendingProcessingStatus(caught.processingStatus);
      }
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
              onChange={handleMediaChange}
              required
              disabled={isSubmitting}
              aria-invalid={Boolean(mediaError)}
              aria-describedby={mediaError ? "post-media-error" : "post-media-help"}
            />
            <span className="create-post-help" id="post-media-help">
              JPG, PNG, or WebP · up to 10 MB. MP4 or MOV · up to 500 MB.
            </span>
            {mediaError && (
              <span className="field-error" id="post-media-error" role="alert">
                {mediaError}
              </span>
            )}
          </label>

          {previewUrl && media && (
            media.type.startsWith("video/") ? (
              <div className="create-post-preview">
                <VideoPlayer src={previewUrl} sourceType={media.type} />
              </div>
            ) : (
              <div className="post-crop-editor">
                <div className="post-crop-ratios" role="group" aria-label="Photo crop ratio">
                  {([{ label: "1:1", ratio: 1 }, { label: "4:5", ratio: 4 / 5 }, { label: "1.91:1", ratio: 1.91 }]).map((option) => (
                    <button key={option.label} className={cropAspect === option.ratio ? "selected" : ""} type="button" onClick={() => { setCropAspect(option.ratio); setCropPosition({ x: 0, y: 0 }); setCropArea(null); }}>
                      {option.label}{option.ratio === 4 / 5 ? " · Default" : ""}
                    </button>
                  ))}
                </div>
                <div className="post-crop-stage" style={{ aspectRatio: `${cropAspect}` }}>
                  <Cropper image={previewUrl} crop={cropPosition} zoom={cropZoom} aspect={cropAspect} onCropChange={setCropPosition} onZoomChange={setCropZoom} onCropComplete={(_, area) => setCropArea(area)} onMediaLoaded={(size) => setSourceDimensions({ width: size.naturalWidth, height: size.naturalHeight })} restrictPosition />
                </div>
                <label className="post-crop-zoom">Zoom <input type="range" min={1} max={3} step={0.01} value={cropZoom} onChange={(event) => setCropZoom(Number(event.target.value))} /></label>
                <div className="post-crop-previews">
                  <div><span>Feed</span><div style={{ aspectRatio: `${cropAspect}` }}><img src={previewUrl} alt="Feed crop preview" style={{ objectPosition: cropPreviewPosition }} /></div></div>
                  <div><span>Profile grid</span><div><img src={previewUrl} alt="Profile grid crop preview" style={{ objectPosition: cropPreviewPosition }} /></div></div>
                </div>
              </div>
            )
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
            <div
              className={`form-alert${pendingPostId && error.includes("still processing") ? " form-alert-warning" : ""}`}
              role={pendingPostId && error.includes("still processing") ? "status" : "alert"}
            >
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
            {error && (
              <button
                className="button button-secondary"
                type={failedPostId || pendingPostId ? "button" : "submit"}
                disabled={isSubmitting || (!media && !failedPostId && !pendingPostId)}
                onClick={() => {
                  if (failedPostId) void retryProcessing();
                  else if (pendingPostId && pendingProcessingStatus === "UPLOADING") void retryProcessing(pendingPostId);
                  else if (pendingPostId) void checkProcessing();
                }}
              >
                {failedPostId || (pendingPostId && pendingProcessingStatus === "UPLOADING")
                  ? "Retry processing"
                  : pendingPostId
                    ? "Check processing"
                    : "Retry upload"}
              </button>
            )}
            <button
              className="button button-primary"
              type="submit"
              disabled={isSubmitting || !media || Boolean(failedPostId || pendingPostId) || (media.type.startsWith("image/") && !cropArea)}
            >
              {isSubmitting ? (uploadProgress >= 100 ? (media?.type.startsWith("video/") ? "Publishing your video…" : "Processing your photo…") : "Uploading…") : "Publish post"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
