import axios from "axios";
import { apiClient } from "./apiClient";

type UploadPurpose = "post-image" | "post-video" | "profile-photo";
type CloudinaryResourceType = "image" | "video";

interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  allowedFormats: string[];
  maxBytes: number;
  resourceType: CloudinaryResourceType;
}

interface UploadSignatureEnvelope {
  success: boolean;
  message: string;
  data: UploadSignature;
}

interface CloudinaryUploadResponse {
  secure_url: string;
  public_id: string;
  resource_type: CloudinaryResourceType;
  bytes: number;
}

export interface UploadedMedia {
  mediaUrl: string;
  mediaPublicId: string;
}

export async function uploadMediaToCloudinary(
  file: File,
  purpose: UploadPurpose,
  onProgress?: (progress: number) => void
): Promise<UploadedMedia> {
  const signatureResponse = await apiClient.post<UploadSignatureEnvelope>(
    "/uploads/signature",
    { purpose }
  );
  const signature = signatureResponse.data.data;

  if (file.size > signature.maxBytes) {
    throw new Error("The selected media exceeds the upload size limit.");
  }

  const form = new FormData();
  form.append("file", file);
  form.append("api_key", signature.apiKey);
  form.append("timestamp", String(signature.timestamp));
  form.append("signature", signature.signature);
  form.append("asset_folder", signature.folder);
  form.append("public_id", signature.publicId);
  form.append("allowed_formats", signature.allowedFormats.join(","));
  form.append("overwrite", "false");

  const response = await axios.post<CloudinaryUploadResponse>(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/${signature.resourceType}/upload`,
    form,
    {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (event) => {
        if (event.total) {
          onProgress?.(Math.round((event.loaded / event.total) * 100));
        }
      },
    }
  );

  const uploaded = response.data;
  if (
    uploaded.public_id !== signature.publicId ||
    uploaded.resource_type !== signature.resourceType ||
    uploaded.bytes > signature.maxBytes ||
    !uploaded.secure_url.startsWith(
      `https://res.cloudinary.com/${signature.cloudName}/`
    )
  ) {
    throw new Error("Cloudinary returned an invalid upload response.");
  }

  return {
    mediaUrl: uploaded.secure_url,
    mediaPublicId: uploaded.public_id,
  };
}
