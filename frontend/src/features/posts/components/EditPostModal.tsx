import {
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { X } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import {
  POST_CAPTION_MAX_LENGTH,
  postsApi,
  type Post,
} from "../posts.api";
import { VideoPlayer } from "./VideoPlayer";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
}

export function EditPostModal({ post, onClose, onUpdated }: Props) {
  const [caption, setCaption] = useState(post.caption);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSaving, onClose]);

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

    const nextCaptionError = !caption.trim()
      ? null
      : caption.length > POST_CAPTION_MAX_LENGTH
        ? `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters.`
        : null;
    setCaptionError(nextCaptionError);

    if (nextCaptionError) return;

    setIsSaving(true);
    try {
      const updatedPost = await postsApi.updatePost(post.id, {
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
            <X aria-hidden="true" />
          </button>
        </header>

        <form className="create-post-form" onSubmit={submit}>
          <div className="create-post-preview">
            {post.mediaType === "video" ? (
              <VideoPlayer src={post.mediaUrl} />
            ) : (
              <img src={post.mediaUrl} alt="Post media" />
            )}
          </div>

          <label className="field-group">
            <span className="field-label">Caption (optional)</span>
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
