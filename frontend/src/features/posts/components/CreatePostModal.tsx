import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import EmojiPicker from "emoji-picker-react";
import { Smile, X } from "lucide-react";
import {
  POST_CAPTION_MAX_LENGTH,
  COPYRIGHT_TEXT,
  postsApi,
  type Post,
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
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const [copyrightError, setCopyrightError] = useState<string | null>(null);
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

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleMediaChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    setMediaError(null);
    if (!selected) {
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
    setMedia(selected);
    setPreviewUrl(URL.createObjectURL(selected));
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
    const nextCopyrightError = copyrightConfirmed
      ? null
      : "Confirm that you own the rights to this upload.";
    setCopyrightError(nextCopyrightError);

    if (!media || nextCaptionError || nextCopyrightError) return;

    setIsSubmitting(true);
    setUploadProgress(0);
    try {
      const post = await postsApi.createPost(
        {
          media,
          caption: caption.trim(),
          copyrightConfirmed: true,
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
        if (!isSubmitting) onClose();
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
            onClick={onClose}
            disabled={isSubmitting}
          >
            ×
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
            <div className="create-post-preview">
              {media.type.startsWith("video/") ? (
                <VideoPlayer src={previewUrl} sourceType={media.type} />
              ) : (
                <img src={previewUrl} alt="Selected post preview" />
              )}
            </div>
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

          <label className="copyright-confirmation">
            <input
              type="checkbox"
              checked={copyrightConfirmed}
              onChange={(event) => {
                setCopyrightConfirmed(event.target.checked);
                setCopyrightError(null);
              }}
              disabled={isSubmitting}
            />
            <span>{COPYRIGHT_TEXT}</span>
          </label>
          {copyrightError && (
            <span className="field-error" role="alert">
              {copyrightError}
            </span>
          )}

          <div className="create-post-content-notice" role="note">
            No sexually explicit content or nudity.
          </div>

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
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            {error && (
              <button
                className="button button-secondary"
                type="submit"
                disabled={isSubmitting || !media}
              >
                Retry
              </button>
            )}
            <button
              className="button button-primary"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Publishing…" : "Publish post"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
