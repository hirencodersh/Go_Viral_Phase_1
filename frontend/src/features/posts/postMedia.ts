export const POST_MEDIA_ACCEPT =
  ".jpg,.jpeg,.jfif,.png,.webp,.mp4,.mov,image/jpeg,image/png,image/webp,video/mp4,video/quicktime";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_VIDEO_SIZE = 500 * 1024 * 1024;
export const getPostMediaType = (file: File): "image" | "video" | null => {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const imageExtension = ["jpg", "jpeg", "jfif", "png", "webp"].includes(extension || "");
  const videoExtension = ["mp4", "mov"].includes(extension || "");
  if (imageExtension) return file.type.startsWith("video/") ? null : "image";
  if (videoExtension) return file.type.startsWith("image/") ? null : "video";
  if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "image";
  if (["video/mp4", "video/quicktime"].includes(file.type)) return "video";
  return null;
};

export const getPostMediaError = (file: File): string | null => {
  const mediaType = getPostMediaType(file);
  if (!mediaType) {
    return "Choose a JPG, JPEG/JFIF, PNG, or WebP image, or an MP4 or MOV video.";
  }
  if (mediaType === "image" && file.size > MAX_IMAGE_SIZE) {
    return "Images must be 10 MB or smaller.";
  }
  if (mediaType === "video" && file.size > MAX_VIDEO_SIZE) {
    return "Videos must be 500 MB or smaller.";
  }
  return null;
};

/**
 * Derive a JPEG poster URL for Cloudinary-hosted video assets so thumbnails
 * render immediately without waiting for video metadata decoding.
 */
export const getVideoPosterUrl = (mediaUrl: string): string | undefined => {
  if (!mediaUrl || mediaUrl.startsWith("blob:") || mediaUrl.startsWith("data:")) {
    return undefined;
  }

  try {
    const parsed = new URL(mediaUrl);
    if (
      parsed.hostname === "res.cloudinary.com" &&
      parsed.pathname.includes("/video/upload/")
    ) {
      const posterPath = parsed.pathname.replace(/\.(mp4|mov|m4v|webm)$/i, ".jpg");
      if (posterPath !== parsed.pathname) {
        parsed.pathname = posterPath;
        return parsed.toString();
      }
    }
  } catch {
    return undefined;
  }

  return undefined;
};

/** Append a first-frame time fragment for non-Cloudinary or blob video previews. */
export const getVideoFrameFallbackUrl = (mediaUrl: string): string => {
  if (!mediaUrl || mediaUrl.includes("#")) return mediaUrl;
  return `${mediaUrl}#t=0.1`;
};
