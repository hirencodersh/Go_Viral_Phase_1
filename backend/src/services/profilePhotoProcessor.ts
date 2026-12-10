import { randomUUID } from "crypto";
import { privateDownloadUrl, uploadProcessedAsset } from "./cloudinary.service";
import { AppError } from "../utils/AppError";

export async function processProfilePhoto(
  ownerId: string,
  originalPublicId: string,
  originalUrl: string
): Promise<{ secureUrl: string; publicId: string }> {
  const { default: sharp } = await import("sharp");
  const format = new URL(originalUrl).pathname.split(".").pop()?.toLowerCase() || "";
  if (!format) throw new AppError(400, "Could not determine profile photo format");
  const response = await fetch(privateDownloadUrl(originalPublicId, format, "image"), {
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new AppError(503, "Could not download the profile photo for processing");
  const input = Buffer.from(await response.arrayBuffer());
  if (input.length > 5 * 1024 * 1024) throw new AppError(400, "Profile photo must be 5 MB or smaller");
  const oriented = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().toBuffer();
  const metadata = await sharp(oriented).metadata();
  const imageWidth = metadata.width || 0;
  const imageHeight = metadata.height || 0;
  if (imageWidth < 320 || imageHeight < 320) {
    throw new AppError(400, "Profile photo must be at least 320px wide and tall");
  }
  const size = Math.min(imageWidth, imageHeight);
  const left = Math.floor((imageWidth - size) / 2);
  const top = Math.floor((imageHeight - size) / 2);
  const output = await sharp(oriented)
    .extract({ left, top, width: size, height: size })
    .resize(320, 320, { fit: "cover", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();
  const asset = await uploadProcessedAsset(output, `${ownerId}/profile/${randomUUID()}`, "image", "webp");
  return asset;
}
