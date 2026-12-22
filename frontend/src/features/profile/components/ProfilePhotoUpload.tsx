import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";

interface Props {
  profilePhoto: string;
  username: string;
  busy: boolean;
  onUpload: (file: File) => Promise<string | null>;
}

interface CropImage {
  file: File;
  url: string;
}

interface ImageDimensions {
  width: number;
  height: number;
}

interface CropOffset {
  x: number;
  y: number;
}

const CROP_FRAME_SIZE = 260;
const CROP_OUTPUT_SIZE = 320;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function ProfileImage({ src, username }: { src: string; username: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="profile-photo profile-photo-default" aria-label={`${username}'s default avatar`}>
        {username.charAt(0).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      className="profile-photo"
      src={src}
      alt={`${username}'s profile`}
      onError={() => setFailed(true)}
    />
  );
}

function cropImageToFile(
  imageUrl: string,
  fileName: string,
  dimensions: ImageDimensions,
  displayScale: number,
  zoom: number,
  offset: CropOffset
): Promise<File> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const sourceCropSize = Math.min(dimensions.width, dimensions.height) / zoom;
      const sourceCenterX = dimensions.width / 2 + offset.x / displayScale;
      const sourceCenterY = dimensions.height / 2 + offset.y / displayScale;
      const sourceX = Math.max(
        0,
        Math.min(dimensions.width - sourceCropSize, sourceCenterX - sourceCropSize / 2)
      );
      const sourceY = Math.max(
        0,
        Math.min(dimensions.height - sourceCropSize, sourceCenterY - sourceCropSize / 2)
      );
      const canvas = document.createElement("canvas");
      canvas.width = CROP_OUTPUT_SIZE;
      canvas.height = CROP_OUTPUT_SIZE;
      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Could not prepare the cropped photo."));
        return;
      }

      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceCropSize,
        sourceCropSize,
        0,
        0,
        CROP_OUTPUT_SIZE,
        CROP_OUTPUT_SIZE
      );
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Could not prepare the cropped photo."));
            return;
          }
          resolve(
            new File([blob], fileName.replace(/\.[^.]+$/, "") + "-cropped.jpg", {
              type: "image/jpeg",
              lastModified: Date.now(),
            })
          );
        },
        "image/jpeg",
        0.92
      );
    };
    image.onerror = () => reject(new Error("Could not read the selected photo."));
    image.src = imageUrl;
  });
}

export function ProfilePhotoUpload({ profilePhoto, username, busy, onUpload }: Props) {
  const [selectedImage, setSelectedImage] = useState<CropImage | null>(null);
  const [imageDimensions, setImageDimensions] = useState<ImageDimensions | null>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState<CropOffset>({ x: 0, y: 0 });
  const [fileError, setFileError] = useState<string | null>(null);
  const dragStart = useRef<{
    pointerId: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => () => {
    if (selectedImage) URL.revokeObjectURL(selectedImage.url);
  }, [selectedImage]);

  const closeEditor = () => {
    if (busy) return;
    setSelectedImage(null);
    setImageDimensions(null);
    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
    setFileError(null);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFileError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFileError("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError("Image must be 5 MB or smaller.");
      return;
    }

    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
    setImageDimensions(null);
    setSelectedImage({ file, url: URL.createObjectURL(file) });
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!imageDimensions || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId || !imageDimensions) return;
    const cropSize = cropFrameSize / zoom;
    const maxOffsetX = (renderedWidth - cropSize) / 2;
    const maxOffsetY = (renderedHeight - cropSize) / 2;
    setOffset({
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, start.offsetX + event.clientX - start.x)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, start.offsetY + event.clientY - start.y)),
    });
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragStart.current?.pointerId === event.pointerId) dragStart.current = null;
  };

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    if (!imageDimensions) return;
    const cropSize = cropFrameSize / nextZoom;
    const maxOffsetX = (renderedWidth - cropSize) / 2;
    const maxOffsetY = (renderedHeight - cropSize) / 2;
    setOffset((current) => ({
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, current.x)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, current.y)),
    }));
  };

  const handleSave = async () => {
    if (!selectedImage || !imageDimensions || busy) return;
    setFileError(null);
    if (imageDimensions.width < CROP_OUTPUT_SIZE || imageDimensions.height < CROP_OUTPUT_SIZE) {
      setFileError("Profile photo must be at least 320px wide and tall.");
      return;
    }
    try {
      const croppedFile = await cropImageToFile(
        selectedImage.url,
        selectedImage.file.name,
        imageDimensions,
        displayScale,
        zoom,
        offset
      );
      const savedPhoto = await onUpload(croppedFile);
      if (savedPhoto) closeEditor();
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not prepare the cropped photo.");
    }
  };

  const displayScale = imageDimensions
    ? Math.min(CROP_FRAME_SIZE / imageDimensions.width, CROP_FRAME_SIZE / imageDimensions.height)
    : 1;
  const renderedWidth = imageDimensions ? imageDimensions.width * displayScale : CROP_FRAME_SIZE;
  const renderedHeight = imageDimensions ? imageDimensions.height * displayScale : CROP_FRAME_SIZE;
  const cropFrameSize = Math.min(renderedWidth, renderedHeight);

  return (
    <div className="profile-photo-wrap">
      {profilePhoto ? (
        <ProfileImage key={profilePhoto} src={profilePhoto} username={username} />
      ) : (
        <div className="profile-photo profile-photo-default" aria-label={`${username}'s default avatar`}>
          {username.charAt(0).toUpperCase()}
        </div>
      )}
      <label className={`profile-photo-button ${busy ? "disabled" : ""}`}>
        Change photo
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleChange}
          disabled={busy}
        />
      </label>
      {fileError && !selectedImage && <span className="field-error" role="alert">{fileError}</span>}

      {selectedImage && (
        <div className="profile-photo-crop-backdrop" role="presentation">
          <section
            className="profile-photo-crop-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-photo-crop-title"
          >
            <header className="profile-photo-crop-header">
              <div>
                <span className="eyebrow">PROFILE PHOTO</span>
                <h2 id="profile-photo-crop-title">Adjust photo</h2>
              </div>
            </header>
            <p className="profile-photo-crop-help">The photo stays fixed. Drag the circular crop selection to reposition it, or adjust its size.</p>
            <div
              className="profile-photo-crop-stage profile-photo-crop-stage-full"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="Drag the circular crop selection over the photo"
              style={{ width: renderedWidth, height: renderedHeight }}
            >
              <img
                className="profile-photo-crop-image-full"
                src={selectedImage.url}
                alt="Selected profile photo"
                draggable={false}
                onLoad={(event) => setImageDimensions({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })}
                onError={() => setFileError("Could not load the selected photo.")}
              />
              <span
                className="profile-photo-crop-outline"
                aria-hidden="true"
                style={{
                  width: cropFrameSize / zoom,
                  height: cropFrameSize / zoom,
                  left: `calc(50% + ${offset.x}px)`,
                  top: `calc(50% + ${offset.y}px)`,
                }}
              />
            </div>
            <label className="profile-photo-zoom-control">
              <span>Crop size</span>
              <input
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step="0.01"
                value={zoom}
                onChange={(event) => handleZoomChange(Number(event.target.value))}
                disabled={busy || !imageDimensions}
                aria-label="Adjust profile photo crop size"
              />
            </label>
            {fileError && <span className="field-error" role="alert">{fileError}</span>}
            <div className="profile-photo-crop-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={closeEditor}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                type="button"
                onClick={() => void handleSave()}
                disabled={busy || !imageDimensions}
              >
                {busy ? "Saving…" : "Save photo"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
