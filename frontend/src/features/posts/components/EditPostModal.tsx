import {
  useEffect,
  useMemo,
  useRef,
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
import {
  usePostMediaEditor,
  type EditableMediaItem,
  type VideoEditPayload,
} from "../usePostMediaEditor";
import { PostMediaEditorView } from "./PostMediaEditorView";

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

class EditSubmissionError extends Error {}

export function EditPostModal({ post, onClose, onUpdated }: Props) {
  useBodyScrollLock();
  const [caption, setCaption] = useState(() => formatEditableCaption(post));
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [mode] = useState<"edit" | "replace">("edit");

  const [replacementVideo, setReplacementVideo] = useState<File | null>(null);
  const [replacementVideoUrl, setReplacementVideoUrl] = useState("");
  const [replacementImages, setReplacementImages] = useState<File[]>([]);
  const [replacementImageUrls, setReplacementImageUrls] = useState<string[]>([]);
  const [replacementRevision, setReplacementRevision] = useState(0);
  const [replacementMediaError, setReplacementMediaError] = useState<
    string | null
  >(null);
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const replacementInputRef = useRef<HTMLInputElement>(null);

  const isMultiImagePost =
    post.mediaType === "image" && (post.mediaItems?.length ?? 0) > 1;

  const inPlaceItems = useMemo<EditableMediaItem[]>(() => {
    if (post.mediaType === "video") {
      return [
        {
          id: post.id,
          kind: "video",
          name: "Current video",
          previewUrl: post.originalMediaUrl || post.mediaUrl,
          trimStart: post.videoTrimStart,
          trimEnd: post.videoTrimEnd,
          coverTime: post.videoCoverTime,
          soundEnabled: post.videoSoundEnabled,
          customCoverUrl: post.posterUrl,
          hasCustomCover: Boolean(post.hasCustomVideoCover),
          aspectRatio: post.aspectRatio,
        },
      ];
    }
    if (isMultiImagePost && post.mediaItems?.length) {
      return post.mediaItems.map((item, index) => ({
        id: `${post.id}-${index}`,
        kind: "image",
        name: `Photo ${index + 1}`,
        previewUrl: item.originalMediaUrl || item.mediaUrl,
        crop: item.crop,
      }));
    }
    return [
      {
        id: post.id,
        kind: "image",
        name: "Current photo",
        previewUrl:
          post.originalMediaUrl ||
          post.mediaItems?.[0]?.originalMediaUrl ||
          post.mediaUrl,
        crop: post.crop ?? post.mediaItems?.[0]?.crop,
      },
    ];
  }, [isMultiImagePost, post]);

  const replacementItems = useMemo<EditableMediaItem[]>(() => {
    if (replacementVideo) {
      return [
        {
          id: `replacement-video-${replacementRevision}`,
          kind: "video",
          name: replacementVideo.name,
          previewUrl: replacementVideoUrl,
        },
      ];
    }
    if (replacementImages.length) {
      return replacementImages.map((file, index) => ({
        id: `replacement-image-${replacementRevision}-${index}`,
        kind: "image",
        name: file.name,
        previewUrl: replacementImageUrls[index] ?? "",
      }));
    }
    return [];
  }, [
    replacementImages,
    replacementImageUrls,
    replacementRevision,
    replacementVideo,
    replacementVideoUrl,
  ]);

  const editorItems = mode === "edit" ? inPlaceItems : replacementItems;
  const editorResetKey =
    mode === "edit"
      ? `edit:${post.id}:${post.mediaType}`
      : `replace:${replacementRevision}`;
  const editor = usePostMediaEditor(editorItems, editorResetKey);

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

  const handleReplacementFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setSubmitError(null);
    setReplacementMediaError(null);

    if (files.length > 5) {
      setReplacementMediaError("A post can contain a maximum of 5 images.");
      return;
    }
    const firstKind = getPostMediaType(files[0]);
    if (!firstKind) {
      setReplacementMediaError(
        post.mediaType === "video"
          ? "Choose an MP4 or MOV video up to 500 MB."
          : "Choose JPG, PNG, or WebP images up to 10 MB each."
      );
      return;
    }
    if (firstKind !== post.mediaType) {
      setReplacementMediaError(
        post.mediaType === "video"
          ? "Choose an MP4 or MOV video to replace this video."
          : "Choose JPG, PNG, or WebP photos to replace this post."
      );
      return;
    }
    if (
      files.length > 1 &&
      (firstKind !== "image" || (post.mediaType === "image" && !isMultiImagePost))
    ) {
      setReplacementMediaError(
        post.mediaType === "video"
          ? "A video post can only be replaced with one video."
          : "Choose one photo to replace this single-photo post."
      );
      return;
    }
    const errors = files
      .map(getPostMediaError)
      .filter((item): item is string => Boolean(item));
    if (errors.length || files.some((file) => getPostMediaType(file) !== firstKind)) {
      setReplacementMediaError(
        errors[0] || "Choose media of the same supported type."
      );
      return;
    }

    // Revoke previous object URLs before creating new ones.
    if (replacementVideoUrl) URL.revokeObjectURL(replacementVideoUrl);
    replacementImageUrls.forEach((url) => URL.revokeObjectURL(url));

    if (firstKind === "video") {
      setReplacementVideo(files[0]);
      setReplacementVideoUrl(URL.createObjectURL(files[0]));
      setReplacementImages([]);
      setReplacementImageUrls([]);
    } else {
      setReplacementImages(files);
      setReplacementImageUrls(files.map((file) => URL.createObjectURL(file)));
      setReplacementVideo(null);
      setReplacementVideoUrl("");
    }
    setCopyrightConfirmed(false);
    setReplacementRevision((current) => current + 1);
  };

  const hasReplacementMedia = Boolean(
    replacementVideo || replacementImages.length
  );

  const saveInPlaceEdits = async () => {
    const payload: Parameters<typeof postsApi.updatePost>[1] = {
      caption: caption.trim(),
    };
    const mediaKind = editor.mediaKind;

    if (mediaKind === "image") {
      if (!editor.hasCropChanges) return payload;
      const instructions = editor.getCropInstructions();
      const undersizedIndex = instructions.findIndex(
        (instruction) => instruction !== null && instruction.width < 320
      );
      if (undersizedIndex >= 0) {
        const width = instructions[undersizedIndex]?.width ?? 0;
        throw new EditSubmissionError(
          `Image ${undersizedIndex + 1} crop is ${Math.round(width)}px wide. Adjust it to at least 320px before saving.`
        );
      }
      if (isMultiImagePost) {
        if (instructions.some((instruction) => !instruction)) {
          throw new EditSubmissionError(
            "Wait for all photo crop previews to finish loading."
          );
        }
        payload.mediaCrops = instructions;
      } else {
        if (!instructions[0]) {
          throw new EditSubmissionError(
            "Wait for the photo crop preview to finish loading."
          );
        }
        payload.crop = instructions[0] ?? null;
      }
      return payload;
    }

    if (mediaKind === "video") {
      const videoEdit: VideoEditPayload | null = editor.getVideoEditPayload();
      if (editor.videoDirty) {
        if (!videoEdit) {
          throw new EditSubmissionError(
            "Wait for the video preview to finish loading before changing its cover."
          );
        }
        payload.videoEdit = videoEdit;
      }
      if (editor.videoCoverFile) {
        if (!editor.videoCoverCropArea) {
          throw new EditSubmissionError(
            "Adjust the cover image crop before saving."
          );
        }
        const croppedCover = await editor.getCroppedCoverFile();
        if (croppedCover) payload.videoCoverFile = croppedCover;
      } else if (editor.hasExistingCustomCover && editor.removeCustomCover) {
        payload.removeVideoCover = true;
      }
    }
    return payload;
  };

  const saveReplacementMedia = async () => {
    if (!hasReplacementMedia || !editor.mediaKind) {
      throw new EditSubmissionError("Choose replacement media first.");
    }
    if (!copyrightConfirmed) {
      throw new EditSubmissionError(
        replacementVideo
          ? "Confirm that you own the rights to this video before uploading it."
          : "Confirm that you own the rights to the selected photo(s) before uploading."
      );
    }
    if (editor.mediaError) {
      throw new EditSubmissionError(editor.mediaError);
    }

    const payload: Parameters<typeof postsApi.updatePost>[1] = {
      caption: caption.trim(),
      copyrightConfirmed: true,
      replacementVideo: replacementVideo ?? undefined,
      replacementImages: replacementImages.length
        ? replacementImages
        : undefined,
    };

    if (replacementVideo) {
      const videoEdit = editor.getVideoEditPayload();
      if (videoEdit) payload.videoEdit = videoEdit;
      if (editor.videoCoverFile) {
        if (!editor.videoCoverCropArea) {
          throw new EditSubmissionError(
            "Adjust the cover image crop before saving."
          );
        }
        const croppedCover = await editor.getCroppedCoverFile();
        if (croppedCover) payload.videoCoverFile = croppedCover;
      }
      return payload;
    }

    const instructions = editor.getCropInstructions();
    const undersizedIndex = instructions.findIndex(
      (instruction) => instruction !== null && instruction.width < 320
    );
    if (undersizedIndex >= 0) {
      const width = instructions[undersizedIndex]?.width ?? 0;
      throw new EditSubmissionError(
        `Image ${undersizedIndex + 1} crop is ${Math.round(width)}px wide. Adjust it to at least 320px before saving.`
      );
    }
    if (replacementImages.length === 1) {
      if (!instructions[0]) {
        throw new EditSubmissionError(
          "Wait for the photo crop preview to finish loading."
        );
      }
      payload.crop = instructions[0];
    } else {
      // Photos the user did not open keep the default 4:5 center crop,
      // matching the Create Post flow where untouched photos send no crop.
      payload.mediaCrops = instructions;
    }
    return payload;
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
    setUploadProgress(0);
    try {
      const payload =
        mode === "edit"
          ? await saveInPlaceEdits()
          : await saveReplacementMedia();
      const updatedPost = await postsApi.updatePost(
        post.id,
        payload,
        setUploadProgress
      );
      onUpdated(updatedPost);
      onClose();
    } catch (error) {
      setSubmitError(getApiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const canSave =
    !isSaving && (mode === "edit" || (hasReplacementMedia && Boolean(editor.mediaKind)));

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

        <form className="create-post-form" onSubmit={submit} noValidate>
          <div className="edit-media-mode-row">
            {mode === "edit" ? (
              <p className="edit-inplace-hint">
                {post.mediaType === "image"
                  ? "Adjust this photo's framing or update the caption. Choose a frame, then drag or zoom the existing photo to fit."
                  : "Change this post's cover or caption. The video itself does not need to be re-uploaded."}
              </p>
            ) : (
              <p className="edit-inplace-hint">
                Upload new media to replace this post&rsquo;s media. This
                cannot be undone.
              </p>
            )}
          </div>

          {mode === "replace" && (
            <div className="edit-replacement-controls">
              <label className="button button-secondary edit-video-picker">
                {hasReplacementMedia
                  ? `Choose different ${post.mediaType === "video" ? "video" : "photo(s)"}`
                  : post.mediaType === "video"
                    ? "Select a new video"
                    : isMultiImagePost
                      ? "Select new photos"
                      : "Select a new photo"}
                <input
                  ref={replacementInputRef}
                  type="file"
                  accept={
                    post.mediaType === "video"
                      ? "video/mp4,video/quicktime,.mp4,.mov"
                      : ".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
                  }
                  multiple={post.mediaType === "image" && isMultiImagePost}
                  onChange={handleReplacementFileChange}
                  disabled={isSaving}
                />
              </label>
              {replacementVideo && (
                <span
                  className="edit-video-filename"
                  title={replacementVideo.name}
                >
                  {replacementVideo.name}
                </span>
              )}
              {replacementImages.length > 0 && (
                <span
                  className="edit-video-filename"
                  title={replacementImages.map((file) => file.name).join(", ")}
                >
                  {replacementImages.length === 1
                    ? replacementImages[0].name
                    : `${replacementImages.length} photos selected: ${replacementImages
                        .map((file) => file.name)
                        .join(", ")}`}
                </span>
              )}
              {hasReplacementMedia && (
                <label className="edit-video-copyright">
                  <input
                    type="checkbox"
                    checked={copyrightConfirmed}
                    onChange={(event) => {
                      setCopyrightConfirmed(event.target.checked);
                      setReplacementMediaError(null);
                    }}
                    disabled={isSaving}
                  />
                  <span>
                    {replacementVideo
                      ? "I own all rights to the audio, visuals, and content in this video."
                      : `I own all rights to the visuals and content in ${
                          replacementImages.length > 1
                            ? "these photos"
                            : "this photo"
                        }.`}
                  </span>
                </label>
              )}
              {replacementMediaError && (
                <span className="field-error" role="alert">
                  {replacementMediaError}
                </span>
              )}
            </div>
          )}

          {mode === "edit" || hasReplacementMedia ? (
            <PostMediaEditorView
              controller={editor}
              disabled={isSaving}
              idPrefix={mode === "edit" ? "edit-post" : "edit-replacement"}
              showVideoTrim={mode !== "edit"}
              showVideoSound={mode !== "edit"}
            />
          ) : null}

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

          {isSaving && (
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
              disabled={!canSave}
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
