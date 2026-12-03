import { useEffect, useState, type FormEvent, type ChangeEvent } from "react";
import {
  POST_CAPTION_MAX_LENGTH,
  POST_TITLE_MAX_LENGTH,
  postsApi,
  type Post,
} from "../posts.api";
import { getPostMediaError, POST_MEDIA_ACCEPT } from "../postMedia";
import { getApiErrorMessage } from "../../auth/auth.api";

interface Props {
  onClose: () => void;
  onCreated: (post: Post) => void;
}

export function CreatePostModal({ onClose, onCreated }: Props) {
  const [media, setMedia] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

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

  const handleTitleChange = (value: string) => {
    if (value.length > POST_TITLE_MAX_LENGTH) {
      setTitle(value.slice(0, POST_TITLE_MAX_LENGTH));
      setTitleError(
        `Title is limited to ${POST_TITLE_MAX_LENGTH} characters. Extra characters were removed.`
      );
      return;
    }

    setTitle(value);
    setTitleError(null);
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

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const nextMediaError = media ? null : "Choose a photo or video to upload.";
    const nextTitleError = !title.trim()
      ? "Add a title for your post."
      : title.length > POST_TITLE_MAX_LENGTH
        ? `Title cannot exceed ${POST_TITLE_MAX_LENGTH} characters.`
        : null;
    const nextCaptionError = !caption.trim()
      ? "Add a caption for your post."
      : caption.length > POST_CAPTION_MAX_LENGTH
        ? `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters.`
        : null;
    setMediaError(nextMediaError);
    setTitleError(nextTitleError);
    setCaptionError(nextCaptionError);

    if (!media || nextTitleError || nextCaptionError) return;

    setIsSubmitting(true);
    setUploadProgress(0);
    try {
      const post = await postsApi.createPost(
        { media, title: title.trim(), caption: caption.trim() },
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
              JPG, PNG, WebP, MP4, WebM, or MOV · up to 50 MB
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
                <video src={previewUrl} controls playsInline />
              ) : (
                <img src={previewUrl} alt="Selected post preview" />
              )}
            </div>
          )}

          <label className="field-group">
            <span className="field-label">Title</span>
            <input
              className="field-control"
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              placeholder="Give your post a title"
              required
              disabled={isSubmitting}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? "post-title-error" : "post-title-counter"}
            />
            {titleError && (
              <span className="field-error" id="post-title-error" role="alert">
                {titleError}
              </span>
            )}
            <span className="create-post-counter" id="post-title-counter">
              {title.length}/{POST_TITLE_MAX_LENGTH}
            </span>
          </label>

          <label className="field-group">
            <span className="field-label">Bio / caption</span>
            <textarea
              className="field-control create-post-caption"
              value={caption}
              onChange={(event) => handleCaptionChange(event.target.value)}
              placeholder="Tell people about your photo or video"
              required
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
          </label>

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
