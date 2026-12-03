import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { getApiErrorMessage } from "../../auth/auth.api";
import {
  POST_CAPTION_MAX_LENGTH,
  POST_TITLE_MAX_LENGTH,
  postsApi,
  type Post,
} from "../posts.api";
import { getPostMediaError, POST_MEDIA_ACCEPT } from "../postMedia";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
}

export function EditPostModal({ post, onClose, onUpdated }: Props) {
  const [media, setMedia] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [title, setTitle] = useState(post.title);
  const [caption, setCaption] = useState(post.caption);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleMediaChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) return;

    const error = getPostMediaError(selected);
    if (error) {
      setMedia(null);
      setPreviewUrl("");
      setMediaError(error);
      event.target.value = "";
      return;
    }

    setMedia(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setMediaError(null);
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
    setSubmitError(null);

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
    setTitleError(nextTitleError);
    setCaptionError(nextCaptionError);

    if (nextTitleError || nextCaptionError) return;

    setIsSaving(true);
    setUploadProgress(0);
    try {
      const updatedPost = await postsApi.updatePost(post.id, {
        title: title.trim(),
        caption: caption.trim(),
        ...(media ? { media } : {}),
      }, setUploadProgress);
      onUpdated(updatedPost);
      onClose();
    } catch (error) {
      setSubmitError(getApiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="create-post-backdrop"
      role="presentation"
      onMouseDown={() => {
        if (!isSaving) onClose();
      }}
    >
      <section
        className="create-post-modal edit-post-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-post-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="create-post-header">
          <div>
            <span className="eyebrow">Update your post</span>
            <h2 id="edit-post-title">Edit post</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close edit post"
            onClick={onClose}
            disabled={isSaving}
          >
            ×
          </button>
        </header>

        <form className="create-post-form" onSubmit={submit}>
          <label className="field-group">
            <span className="field-label">Photo or video</span>
            <input
              className="field-control create-post-file"
              type="file"
              accept={POST_MEDIA_ACCEPT}
              onChange={handleMediaChange}
              disabled={isSaving}
              aria-describedby="edit-post-media-help"
            />
            <span className="create-post-help" id="edit-post-media-help">
              {media
                ? `Replacing ${post.mediaType} with ${media.type.startsWith("image/") ? "image" : "video"}.`
                : "Current media is shown below. Choose a file to replace it."}
            </span>
            {mediaError && (
              <span className="field-error" role="alert">
                {mediaError}
              </span>
            )}
          </label>

          <div className="create-post-preview">
            {previewUrl && media ? (
              media.type.startsWith("video/") ? (
                <video src={previewUrl} controls playsInline />
              ) : (
                <img src={previewUrl} alt="Selected replacement preview" />
              )
            ) : post.mediaType === "video" ? (
              <video src={post.mediaUrl} controls preload="metadata" playsInline />
            ) : (
              <img src={post.mediaUrl} alt={post.title} />
            )}
          </div>

          <label className="field-group">
            <span className="field-label">Title</span>
            <input
              className="field-control"
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              placeholder="Give your post a title"
              disabled={isSaving}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? "edit-title-error" : "edit-title-counter"}
            />
            {titleError && (
              <span className="field-error" id="edit-title-error" role="alert">
                {titleError}
              </span>
            )}
            <span className="create-post-counter" id="edit-title-counter">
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
              disabled={isSaving}
              aria-invalid={Boolean(captionError)}
              aria-describedby={
                captionError ? "edit-caption-error" : "edit-caption-counter"
              }
            />
            {captionError && (
              <span className="field-error" id="edit-caption-error" role="alert">
                {captionError}
              </span>
            )}
            <span className="create-post-counter" id="edit-caption-counter">
              {caption.length}/{POST_CAPTION_MAX_LENGTH}
            </span>
          </label>

          {submitError && (
            <div className="form-alert" role="alert">
              {submitError}
            </div>
          )}

          {isSaving && media && (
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
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              type="submit"
              disabled={isSaving}
            >
              {isSaving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
