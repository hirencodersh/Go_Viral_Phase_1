export const POST_MEDIA_ACCEPT =
  "image/jpeg,image/png,image/webp,video/mp4,video/quicktime";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_VIDEO_SIZE = 500 * 1024 * 1024;
const ACCEPTED_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
]);

export const getPostMediaError = (file: File): string | null => {
  if (!ACCEPTED_MEDIA_TYPES.has(file.type)) {
    return "Choose a JPG, PNG, or WebP image, or an MP4 or MOV video.";
  }
  if (file.type.startsWith("image/") && file.size > MAX_IMAGE_SIZE) {
    return "Images must be 10 MB or smaller.";
  }
  if (file.type.startsWith("video/") && file.size > MAX_VIDEO_SIZE) {
    return "Videos must be 500 MB or smaller.";
  }
  return null;
};
