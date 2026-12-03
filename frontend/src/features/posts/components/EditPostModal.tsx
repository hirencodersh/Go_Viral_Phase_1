import { useState, type FormEvent } from "react";
import { getApiErrorMessage } from "../../auth/auth.api";
import {
  POST_CAPTION_MAX_LENGTH,
  POST_TITLE_MAX_LENGTH,
  postsApi,
  type Post,
} from "../posts.api";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
}

export function EditPostModal({ post, onClose, onUpdated }: Props) {
  const [title, setTitle] = useState(post.title);
  const [caption, setCaption] = useState(post.caption);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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
    const nextCaptionError =
      caption.length > POST_CAPTION_MAX_LENGTH
        ? `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters.`
        : null;
    setTitleError(nextTitleError);
    setCaptionError(nextCaptionError);

    if (nextTitleError || nextCaptionError) return;

    setIsSaving(true);
    try {
      const updatedPost = await postsApi.updatePost(post.id, {
        title: title.trim(),
        caption: caption.trim(),
      });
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
