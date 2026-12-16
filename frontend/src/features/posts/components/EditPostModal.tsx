import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { X } from "lucide-react";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useBodyScrollLock } from "../../../hooks/useBodyScrollLock";
import {
  POST_CAPTION_MAX_LENGTH,
  postsApi,
  type Post,
} from "../posts.api";
import { getPostMediaError, getPostMediaType } from "../postMedia";
import { VideoPlayer } from "./VideoPlayer";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
}

export function EditPostModal({ post, onClose, onUpdated }: Props) {
  useBodyScrollLock();
  const [caption, setCaption] = useState(post.caption);
  const [replacementVideo, setReplacementVideo] = useState<File | null>(null);
  const [replacementVideoUrl, setReplacementVideoUrl] = useState("");
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!replacementVideoUrl) return;
    return () => URL.revokeObjectURL(replacementVideoUrl);
  }, [replacementVideoUrl]);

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

  const handleVideoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fileError = getPostMediaError(file);
    if (fileError || getPostMediaType(file) !== "video") {
      setMediaError(fileError || "Choose an MP4 or MOV video up to 500 MB.");
      return;
    }
    setMediaError(null);
    setReplacementVideo(file);
    setReplacementVideoUrl(URL.createObjectURL(file));
    setCopyrightConfirmed(false);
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
    if (replacementVideo && !copyrightConfirmed) {
      setMediaError("Confirm that you own the rights to this video before uploading it.");
      return;
    }

    setIsSaving(true);
    try {
      const updatedPost = await postsApi.updatePost(post.id, {
        caption: caption.trim(),
        replacementVideo: replacementVideo || undefined,
        copyrightConfirmed: replacementVideo && copyrightConfirmed ? true : undefined,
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
              replacementVideoUrl ? (
                <video className="edit-replacement-video" src={replacementVideoUrl} controls playsInline preload="metadata" />
              ) : (
                <VideoPlayer src={post.mediaUrl} poster={post.posterUrl} aspectRatio={post.aspectRatio} />
              )
            ) : (
              <img src={post.mediaUrl} alt="Post media" />
            )}
          </div>

          {post.mediaType === "video" && (
            <div className="edit-replacement-controls">
              <label className="button button-secondary edit-video-picker">
                {replacementVideo ? "Choose another video" : "Select a different video"}
                <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov" onChange={handleVideoChange} disabled={isSaving} />
              </label>
              {replacementVideo && (
                <>
                  <span className="edit-video-filename" title={replacementVideo.name}>{replacementVideo.name}</span>
                  <label className="edit-video-copyright">
                    <input
                      type="checkbox"
                      checked={copyrightConfirmed}
                      onChange={(event) => {
                        setCopyrightConfirmed(event.target.checked);
                        setMediaError(null);
                      }}
                      disabled={isSaving}
                    />
                    <span>I own all rights to the audio, visuals, and content in this video.</span>
                  </label>
                </>
              )}
              {mediaError && <span className="field-error" role="alert">{mediaError}</span>}
            </div>
          )}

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
              {isSaving ? (replacementVideo ? "Uploading video…" : "Saving…") : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
