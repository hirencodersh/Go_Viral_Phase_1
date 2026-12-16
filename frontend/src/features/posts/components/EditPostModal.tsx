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
import { PostImageCarousel } from "./PostImageCarousel";
import { VideoPlayer } from "./VideoPlayer";

interface Props {
  post: Post;
  onClose: () => void;
  onUpdated: (post: Post) => void;
}

const escapeHashtagRegex = (tag: string) =>
  tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const formatEditableCaption = (post: Post): string => {
  const baseCaption = post.caption || "";
  const missingTags = (post.hashtags ?? []).filter((tag) => {
    const matcher = new RegExp(
      `(^|[^\\p{L}\\p{N}_])#${escapeHashtagRegex(tag)}(?![\\p{L}\\p{N}_])`,
      "iu"
    );
    return !matcher.test(baseCaption);
  });
  if (missingTags.length === 0) return baseCaption;
  const tagsSuffix = missingTags.map((tag) => `#${tag}`).join(" ");
  const trimmed = baseCaption.trimEnd();
  return trimmed ? `${trimmed} ${tagsSuffix}` : tagsSuffix;
};

export function EditPostModal({ post, onClose, onUpdated }: Props) {
  useBodyScrollLock();
  const [caption, setCaption] = useState(() => formatEditableCaption(post));
  const [replacementVideo, setReplacementVideo] = useState<File | null>(null);
  const [replacementVideoUrl, setReplacementVideoUrl] = useState("");
  const [replacementImages, setReplacementImages] = useState<File[]>([]);
  const [replacementImageUrls, setReplacementImageUrls] = useState<string[]>([]);
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const hasReplacementMedia = Boolean(replacementVideo || replacementImages.length);

  const detectedHashtags = Array.from(
    caption.matchAll(/(^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu)
  ).reduce<string[]>((tags, match) => {
    const tag = match[2];
    if (!tags.some((existing) => existing.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      tags.push(tag);
    }
    return tags;
  }, []);

  useEffect(() => {
    if (!replacementVideoUrl) return;
    return () => URL.revokeObjectURL(replacementVideoUrl);
  }, [replacementVideoUrl]);

  useEffect(() => {
    if (replacementImageUrls.length === 0) return;
    return () => replacementImageUrls.forEach((url) => URL.revokeObjectURL(url));
  }, [replacementImageUrls]);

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

  const handleImagesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    if (files.length > 5) {
      setMediaError("A post can contain a maximum of 5 images.");
      return;
    }
    const errors = files.map(getPostMediaError).filter((item): item is string => Boolean(item));
    if (errors.length || files.some((file) => getPostMediaType(file) !== "image")) {
      setMediaError(errors[0] || "Choose JPG, JPEG/JFIF, PNG, or WebP images up to 10 MB each.");
      return;
    }
    setMediaError(null);
    setReplacementImages(files);
    setReplacementImageUrls(files.map((file) => URL.createObjectURL(file)));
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
    if (hasReplacementMedia && !copyrightConfirmed) {
      setMediaError(
        replacementVideo
          ? "Confirm that you own the rights to this video before uploading it."
          : "Confirm that you own the rights to the selected photo(s) before uploading."
      );
      return;
    }

    setIsSaving(true);
    setUploadProgress(0);
    try {
      const updatedPost = await postsApi.updatePost(
        post.id,
        {
          caption: caption.trim(),
          replacementVideo: replacementVideo || undefined,
          replacementImages: replacementImages.length ? replacementImages : undefined,
          copyrightConfirmed: hasReplacementMedia && copyrightConfirmed ? true : undefined,
        },
        hasReplacementMedia ? setUploadProgress : undefined
      );
      onUpdated(updatedPost);
      onClose();
    } catch (error) {
      setSubmitError(getApiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const previewImagePost: Post = replacementImageUrls.length
    ? {
        ...post,
        mediaUrl: replacementImageUrls[0],
        mediaItems: replacementImageUrls.map((url) => ({ mediaUrl: url })),
      }
    : post;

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
              <PostImageCarousel post={previewImagePost} />
            )}
          </div>

          {post.mediaType === "video" ? (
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
          ) : (
            <div className="edit-replacement-controls">
              <label className="button button-secondary edit-video-picker">
                {replacementImages.length ? "Choose other photo(s)" : "Select a different photo"}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleImagesChange}
                  disabled={isSaving}
                />
              </label>
              {replacementImages.length > 0 && (
                <>
                  <span
                    className="edit-video-filename"
                    title={replacementImages.map((file) => file.name).join(", ")}
                  >
                    {replacementImages.length === 1
                      ? replacementImages[0].name
                      : `${replacementImages.length} photos selected: ${replacementImages.map((file) => file.name).join(", ")}`}
                  </span>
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
                    <span>
                      I own all rights to the visuals and content in {replacementImages.length > 1 ? "these photos" : "this photo"}.
                    </span>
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

          {detectedHashtags.length > 0 && (
            <div className="create-post-help" aria-label="Detected hashtags">
              Hashtags: {detectedHashtags.map((tag) => `#${tag}`).join(" ")}
            </div>
          )}

          {submitError && (
            <div className="form-alert" role="alert">
              {submitError}
            </div>
          )}

          {isSaving && hasReplacementMedia && (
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
              {isSaving
                ? replacementVideo
                  ? "Uploading video…"
                  : replacementImages.length
                    ? "Uploading photo…"
                    : "Saving…"
                : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
