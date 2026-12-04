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
      type: "upload",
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

  if (
    resource.secure_url !== secureUrl ||
    !rules.formats.includes(resource.format) ||
    typeof resource.bytes !== "number" ||
    resource.bytes > rules.maxBytes
  ) {
    await destroyUploadedAsset(publicId, rules.resourceType);
    throw new AppError(400, "Uploaded media could not be verified");
  }

  return resource.secure_url;
};

export const destroyUploadedAsset = async (
  publicId: string,
  resourceType: CloudinaryResourceType
): Promise<void> => {
  getCloudinaryConfig();
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      type: "upload",
      invalidate: true,
    });
  } catch (error) {
    console.error(
      "Failed to clean up an invalid Cloudinary upload:",
      error instanceof Error ? error.message : "Unknown Cloudinary error"
    );
  }
};
