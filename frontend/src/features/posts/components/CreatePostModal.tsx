import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import EmojiPicker from "emoji-picker-react";
import { Plus, Smile, X } from "lucide-react";
import {
  POST_CAPTION_MAX_LENGTH,
  postsApi,
  type Post,
} from "../posts.api";
import {
  getPostMediaError,
  getPostMediaType,
  POST_MEDIA_ACCEPT,
} from "../postMedia";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useBodyScrollLock } from "../../../hooks/useBodyScrollLock";
import {
  usePostMediaEditor,
  type EditableMediaItem,
} from "../usePostMediaEditor";
import { PostMediaEditorView } from "./PostMediaEditorView";

interface Props {
  onClose: () => void;
  onCreated: (post: Post) => void;
}

export function CreatePostModal({ onClose, onCreated }: Props) {
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [mediaRevision, setMediaRevision] = useState(0);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const captionInputRef = useRef<HTMLTextAreaElement>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const addImagesInputRef = useRef<HTMLInputElement>(null);
  const replacementImageIndexRef = useRef(0);
  const previewUrlsRef = useRef<string[]>([]);
  useBodyScrollLock();

  const items = useMemo<EditableMediaItem[]>(
    () =>
      mediaFiles.map((file, index) => {
        const kind = getPostMediaType(file);
        const id = `${index}-${file.name}-${file.size}-${file.lastModified}`;
        if (kind === "video") {
          return {
            id,
            kind: "video",
            name: file.name,
            previewUrl: previewUrls[index] ?? "",
          };
        }
        return {
          id,
          kind: "image",
          name: file.name,
          previewUrl: previewUrls[index] ?? "",
        };
      }),
    [mediaFiles, previewUrls]
  );

  const editor = usePostMediaEditor(items, mediaRevision);
  const mediaKind = editor.mediaKind;
  const isMultiImage = editor.isMultiImage;
  const imagePreviewMode = editor.imagePreviewMode;
  const mediaError = selectionError || editor.mediaError;

  const detectedHashtags = Array.from(
    caption.matchAll(/(^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]+)/gu)
  ).reduce<string[]>((tags, match) => {
    const tag = match[2];
    if (!tags.some((existing) => existing.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      tags.push(tag);
    }
    return tags;
  }, []);

  const closeModal = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    previewUrlsRef.current = previewUrls;
  }, [previewUrls]);

  useEffect(() => {
    return () =>
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) closeModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, closeModal]);

  const handleMediaChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";
    setSelectionError(null);
    if (selectedFiles.length === 0) return;
    if (selectedFiles.length > 5) {
      setSelectionError(
        "A post can contain a maximum of 5 images. Remove some files and try again."
      );
      event.target.value = "";
      return;
    }
    const errors = selectedFiles
      .map(getPostMediaError)
      .filter((item): item is string => Boolean(item));
    const selectedKinds = selectedFiles.map(getPostMediaType);
    if (
      errors.length ||
      selectedKinds.some((kind) => !kind) ||
      new Set(selectedKinds).size > 1 ||
      (selectedFiles.length > 1 && selectedKinds[0] !== "image")
    ) {
      setSelectionError(
        errors[0] || "Choose one video or up to 5 images of the same type."
      );
      event.target.value = "";
      return;
    }
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    setMediaFiles(selectedFiles);
    setPreviewUrls(selectedFiles.map((file) => URL.createObjectURL(file)));
    setMediaRevision((current) => current + 1);
  };

  const handleAddImages = (event: ChangeEvent<HTMLInputElement>) => {
    const additions = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (additions.length === 0) return;
    setSelectionError(null);
    if (mediaKind !== "image") {
      setSelectionError("Photos can only be added to an image post.");
      return;
    }
    if (mediaFiles.length + additions.length > 5) {
      const remaining = 5 - mediaFiles.length;
      setSelectionError(
        `You can add ${remaining} more ${remaining === 1 ? "photo" : "photos"}.`
      );
      return;
    }
    const errors = additions
      .map(getPostMediaError)
      .filter((item): item is string => Boolean(item));
    if (
      errors.length ||
      additions.some((file) => getPostMediaType(file) !== "image")
    ) {
      setSelectionError(errors[0] || "Choose JPG, PNG, or WebP photos to add.");
      return;
    }
    const additionUrls = additions.map((file) => URL.createObjectURL(file));
    setMediaFiles((current) => [...current, ...additions]);
    setPreviewUrls((current) => [...current, ...additionUrls]);
  };

  const handleReplaceImage = (event: ChangeEvent<HTMLInputElement>) => {
    const replacement = event.target.files?.[0];
    event.target.value = "";
    if (!replacement) return;

    const replacementError = getPostMediaError(replacement);
    if (replacementError) {
      setSelectionError(replacementError);
      return;
    }
    if (getPostMediaType(replacement) !== "image") {
      setSelectionError("Replace this image with a JPG, PNG, or WebP photo.");
      return;
    }

    setSelectionError(null);
    editor.setMediaError(null);
    setError(null);
    const activeIndex = replacementImageIndexRef.current;
    const currentUrl = previewUrls[activeIndex];
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    const nextFiles = [...mediaFiles];
    nextFiles[activeIndex] = replacement;
    const nextUrls = [...previewUrls];
    nextUrls[activeIndex] = URL.createObjectURL(replacement);
    setMediaFiles(nextFiles);
    setPreviewUrls(nextUrls);
    editor.resetActiveCrop();
  };

  const handleRemoveImage = (index: number) => {
    const removedUrl = previewUrls[index];
    if (removedUrl) URL.revokeObjectURL(removedUrl);
    setMediaFiles((current) =>
      current.filter((_, itemIndex) => itemIndex !== index)
    );
    setPreviewUrls((current) =>
      current.filter((_, itemIndex) => itemIndex !== index)
    );
    setSelectionError(null);
    setMediaRevision((current) => current + 1);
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

  const cropInstructions = editor.getCropInstructions();
  const videoEdit = mediaKind === "video" ? editor.getVideoEditPayload() : null;
  const videoValidationError =
    mediaKind === "video" ? editor.getVideoValidationError(true) : null;
  const videoReady =
    mediaKind !== "video" ||
    (Boolean(editor.videoSourceDimensions) &&
      Boolean(videoEdit) &&
      !videoValidationError &&
      !(editor.videoCoverFile && !editor.videoCoverCropArea));
  const singleImageReady =
    mediaKind !== "image" ||
    mediaFiles.length !== 1 ||
    imagePreviewMode === "profile-grid" ||
    Boolean(cropInstructions[0]);
  const canSubmit =
    !isSubmitting &&
    mediaFiles.length > 0 &&
    Boolean(mediaKind) &&
    videoReady &&
    singleImageReady;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const nextMediaError = mediaFiles.length
      ? selectionError ||
        editor.mediaError ||
        videoValidationError ||
        (mediaKind === "image" &&
        mediaFiles.length === 1 &&
        imagePreviewMode !== "profile-grid" &&
        !cropInstructions[0]
          ? "Wait for the photo crop preview to finish loading."
          : null)
      : "Choose a photo or video to upload.";
    const nextCaptionError = !caption.trim()
      ? null
      : caption.length > POST_CAPTION_MAX_LENGTH
        ? `Caption cannot exceed ${POST_CAPTION_MAX_LENGTH} characters.`
        : null;
    setSelectionError(nextMediaError);
    setCaptionError(nextCaptionError);

    if (
      mediaFiles.length === 0 ||
      nextMediaError ||
      nextCaptionError ||
      !mediaKind
    ) {
      return;
    }
    if (mediaKind === "image") {
      const undersizedIndex = cropInstructions.findIndex(
        (instruction) => instruction !== null && instruction.width < 320
      );
      if (undersizedIndex >= 0) {
        const width = cropInstructions[undersizedIndex]?.width ?? 0;
        setSelectionError(
          `Image ${undersizedIndex + 1} crop is ${Math.round(width)}px wide. Adjust it to at least 320px before uploading.`
        );
        return;
      }
    }
    if (mediaKind === "video" && !videoEdit) {
      setSelectionError("Wait for the video preview to finish loading.");
      return;
    }
    setIsSubmitting(true);
    setUploadProgress(0);
    try {
      const croppedCover = await editor.getCroppedCoverFile();
      const post = await postsApi.createPost(
        {
          media: mediaFiles,
          caption: caption.trim(),
          copyrightConfirmed: true,
          crop:
            mediaKind === "image" && mediaFiles.length === 1
              ? cropInstructions[0] ?? undefined
              : undefined,
          videoEdit: mediaKind === "video" && videoEdit ? videoEdit : undefined,
          videoCoverFile: croppedCover,
          mediaCrops: isMultiImage
            ? cropInstructions.map((instruction) => instruction ?? undefined)
            : undefined,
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
              aria-describedby={
                mediaError ? "post-media-error" : "post-media-help"
              }
            />
            <span className="create-post-help" id="post-media-help">
              JPG, PNG, or WebP · up to 10 MB each, up to 5 images. MP4 or MOV ·
              up to 500 MB.
            </span>
            {mediaError && (
              <span className="field-error" id="post-media-error" role="alert">
                {mediaError}
              </span>
            )}
          </label>
          {mediaKind === "image" && mediaFiles.length < 5 && (
            <div className="create-post-add-media">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => addImagesInputRef.current?.click()}
                disabled={isSubmitting}
              >
                <Plus aria-hidden="true" />
                Add photos
              </button>
              <span>{mediaFiles.length} of 5 selected</span>
            </div>
          )}
          <input
            ref={addImagesInputRef}
            className="visually-hidden"
            type="file"
            accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
            multiple
            onChange={handleAddImages}
            tabIndex={-1}
            aria-label="Add photos to post"
          />
          <input
            ref={replaceImageInputRef}
            className="visually-hidden"
            type="file"
            accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/png,image/webp"
            onChange={handleReplaceImage}
            tabIndex={-1}
            aria-label={`Choose replacement for image ${editor.activeMediaIndex + 1}`}
          />

          <PostMediaEditorView
            controller={editor}
            disabled={isSubmitting}
            idPrefix="create-post"
            onReplaceImage={
              mediaKind === "image"
                ? () => {
                    replacementImageIndexRef.current = editor.activeMediaIndex;
                    replaceImageInputRef.current?.click();
                  }
                : undefined
            }
            onRemoveImage={
              mediaKind === "image" ? handleRemoveImage : undefined
            }
          />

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
              aria-describedby={
                captionError ? "post-caption-error" : "post-caption-counter"
              }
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
              disabled={!canSubmit}
            >
              {isSubmitting
                ? uploadProgress >= 100
                  ? "Creating your post…"
                  : "Uploading…"
                : "Publish post"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
