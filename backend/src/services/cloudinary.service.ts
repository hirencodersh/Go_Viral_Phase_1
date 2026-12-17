import { randomUUID } from "crypto";
import { v2 as cloudinary } from "cloudinary";
import { AppError } from "../utils/AppError";

export type UploadPurpose = "post-image" | "post-video" | "profile-photo";
type CloudinaryResourceType = "image" | "video";

export const COPYRIGHT_TEXT =
  "I own all rights to the audio, visuals and content in this upload.";

const uploadRules: Record<
  UploadPurpose,
  {
    folder: (userId: string) => string;
      resourceType: CloudinaryResourceType;
    formats: string[];
    maxBytes: number;
  }
> = {
  "post-image": {
    folder: (userId) => `social-media-platform/${userId}/posts`,
    resourceType: "image",
    formats: ["jpg", "jpeg", "png", "webp"],
    maxBytes: 10 * 1024 * 1024,
  },
  "post-video": {
    folder: (userId) => `social-media-platform/${userId}/posts`,
    resourceType: "video",
    formats: ["mp4", "mov"],
    maxBytes: 500 * 1024 * 1024,
  },
  "profile-photo": {
    folder: (userId) => `social-media-platform/${userId}/profile`,
    resourceType: "image",
    formats: ["jpg", "png", "webp"],
    maxBytes: 5 * 1024 * 1024,
  },
};

const isPrivatePurpose = (_purpose: UploadPurpose) => true;

const getCloudinaryConfig = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  const missingVariables = [
    !cloudName && "CLOUDINARY_CLOUD_NAME",
    !apiKey && "CLOUDINARY_API_KEY",
    !apiSecret && "CLOUDINARY_API_SECRET",
  ].filter((variable): variable is string => Boolean(variable));

  if (!cloudName || !apiKey || !apiSecret) {
    console.error(
      "Cloudinary media uploads are not configured. Missing:",
      missingVariables.join(", ")
    );
    throw new AppError(503, "Media uploads are not configured");
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return { cloudName, apiKey, apiSecret };
};

export const createUploadSignature = (
  userId: string,
  purpose: UploadPurpose
) => {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const rules = uploadRules[purpose];
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = rules.folder(userId);
  const publicId = `${folder}/${randomUUID()}`;
  const signatureParams = {
    allowed_formats: rules.formats.join(","),
    asset_folder: folder,
    overwrite: false,
    ...(isPrivatePurpose(purpose) ? { type: "authenticated" } : {}),
    public_id: publicId,
    timestamp,
  };

  return {
    cloudName,
    apiKey,
    timestamp,
    signature: cloudinary.utils.api_sign_request(signatureParams, apiSecret),
    folder,
    publicId,
    allowedFormats: rules.formats,
    maxBytes: rules.maxBytes,
    resourceType: rules.resourceType,
    deliveryType: isPrivatePurpose(purpose) ? "authenticated" : "upload",
  };
};

export const verifyUploadedAsset = async (
  userId: string,
  purpose: UploadPurpose,
  publicId: string,
  secureUrl: string
): Promise<string> => {
  getCloudinaryConfig();
  const rules = uploadRules[purpose];

  const expectedPublicIdPrefix = `${rules.folder(userId)}/`;
  if (
    publicId.length > 255 ||
    !publicId.startsWith(expectedPublicIdPrefix) ||
    !/^[\w/-]+$/.test(publicId)
  ) {
    throw new AppError(400, "Uploaded media could not be verified");
  }

  let resource;
  try {
    resource = await cloudinary.api.resource(publicId, {
      resource_type: rules.resourceType,
      type: isPrivatePurpose(purpose) ? "authenticated" : "upload",
    });
  } catch (error) {
    const statusCode =
      typeof error === "object" &&
      error !== null &&
      "http_code" in error &&
      typeof error.http_code === "number"
        ? error.http_code
        : undefined;

    if (statusCode === 404) {
      throw new AppError(400, "Uploaded media could not be verified");
    }

    console.error(
      "Cloudinary asset verification failed:",
      error instanceof Error ? error.message : "Unknown Cloudinary error"
    );
    throw new AppError(503, "Could not verify uploaded media");
  }

  if (
    resource.public_id !== publicId ||
    resource.resource_type !== rules.resourceType ||
    typeof resource.secure_url !== "string"
  ) {
    throw new AppError(400, "Uploaded media could not be verified");
  }

  if (purpose === "profile-photo" && ((resource.width || 0) < 320 || (resource.height || 0) < 320)) {
    await destroyUploadedAsset(publicId, rules.resourceType, "authenticated");
    throw new AppError(400, "Profile photo must be at least 320px wide and tall");
  }

  if (
    (isPrivatePurpose(purpose) ? false : resource.secure_url !== secureUrl) ||
    !rules.formats.includes(resource.format) ||
    typeof resource.bytes !== "number" ||
    resource.bytes > rules.maxBytes
  ) {
    await destroyUploadedAsset(publicId, rules.resourceType, isPrivatePurpose(purpose) ? "authenticated" : "upload");
    throw new AppError(400, "Uploaded media could not be verified");
  }

  return resource.secure_url;
};

export const signedAuthenticatedImageUrl = (
  publicId: string,
  originalUrl: string
): string => {
  getCloudinaryConfig();
  const format = new URL(originalUrl).pathname.split(".").pop()?.toLowerCase();
  return cloudinary.url(publicId, {
    resource_type: "image",
    type: "authenticated",
    ...(format ? { format } : {}),
    secure: true,
    sign_url: true,
  });
};

export const signedAuthenticatedVideoUrl = (
  publicId: string,
  originalUrl: string
): string => {
  getCloudinaryConfig();
  const format = new URL(originalUrl).pathname.split(".").pop()?.toLowerCase();
  return cloudinary.url(publicId, {
    resource_type: "video",
    type: "authenticated",
    ...(format ? { format } : {}),
    secure: true,
    sign_url: true,
  });
};

export const verifyUploadedVideo = async (
  userId: string,
  publicId: string,
  secureUrl: string
): Promise<{ originalUrl: string; playbackUrl: string; format: string; width?: number; height?: number; durationSeconds?: number }> => {
  const originalUrl = await verifyUploadedAsset(userId, "post-video", publicId, secureUrl);
  let resource;
  try {
    resource = await cloudinary.api.resource(publicId, {
      resource_type: "video",
      type: "authenticated",
    });
  } catch (error) {
    console.error("Cloudinary video metadata lookup failed:", error instanceof Error ? error.message : "Unknown Cloudinary error");
    throw new AppError(503, "Could not verify uploaded video details");
  }
  // Cloudinary's Admin API can omit technical metadata for some authenticated
  // uploads. Verification above checks ownership, format and byte limit; FFprobe
  // in the background processor is the source of truth for playability,
  // duration and dimensions. Do not reject a valid upload just because these
  // optional fields are absent here.
  const width = Number(resource.width);
  const height = Number(resource.height);
  const duration = Number(resource.duration);
  const durationSeconds = Number.isFinite(duration) && duration > 0 ? duration : undefined;
  const validWidth = Number.isFinite(width) && width > 0 ? width : undefined;
  const validHeight = Number.isFinite(height) && height > 0 ? height : undefined;
  const format = String(resource.format || new URL(originalUrl).pathname.split(".").pop() || "mp4").toLowerCase();

  const playbackUrl = cloudinary.url(publicId, {
    resource_type: "video",
    type: "authenticated",
    ...(Number.isFinite(Number(resource.version)) ? { version: Number(resource.version) } : {}),
    format,
    secure: true,
    sign_url: true,
  });
  return { originalUrl, playbackUrl, format, width: validWidth, height: validHeight, durationSeconds };
};

export const privateDownloadUrl = (publicId: string, format: string, resourceType: CloudinaryResourceType) => {
  getCloudinaryConfig();
  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: resourceType,
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + 15 * 60,
  });
};

export const uploadProcessedAsset = async (
  buffer: Buffer,
  publicId: string,
  resourceType: CloudinaryResourceType,
  format: string
): Promise<{ secureUrl: string; publicId: string }> => {
  getCloudinaryConfig();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { public_id: publicId, resource_type: resourceType, format, overwrite: true, invalidate: true },
      (error, result) => {
        if (error || !result?.secure_url || !result.public_id) {
          reject(error || new Error("Cloudinary did not return the processed asset"));
          return;
        }
        resolve({ secureUrl: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });
};

export const uploadProcessedFile = async (
  filePath: string,
  publicId: string,
  resourceType: CloudinaryResourceType,
  format: string
): Promise<{ secureUrl: string; publicId: string }> => {
  getCloudinaryConfig();
  const result = await cloudinary.uploader.upload(filePath, {
    public_id: publicId,
    resource_type: resourceType,
    format,
    overwrite: true,
    invalidate: true,
  });
  return { secureUrl: result.secure_url, publicId: result.public_id };
};

export const destroyUploadedAsset = async (
  publicId: string,
  resourceType: CloudinaryResourceType,
  deliveryType: "upload" | "authenticated" = "upload"
): Promise<void> => {
  getCloudinaryConfig();
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      type: deliveryType,
      invalidate: true,
    });
  } catch (error) {
    console.error(
      "Failed to clean up an invalid Cloudinary upload:",
      error instanceof Error ? error.message : "Unknown Cloudinary error"
    );
  }
};
