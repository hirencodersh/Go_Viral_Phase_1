export const POST_MEDIA_ACCEPT =
  "image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime";

const MAX_MEDIA_SIZE = 50 * 1024 * 1024;
const ACCEPTED_MEDIA_TYPES = new Set(POST_MEDIA_ACCEPT.split(","));

export const getPostMediaError = (file: File): string | null => {
  if (!ACCEPTED_MEDIA_TYPES.has(file.type)) {
    return "Choose a JPG, PNG, or WebP image, or an MP4, WebM, or MOV video.";
  }
  if (file.size > MAX_MEDIA_SIZE) {
    return "Media must be 50 MB or smaller.";
  }
  return null;
};
