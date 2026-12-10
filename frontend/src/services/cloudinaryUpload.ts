import axios from "axios";
import { apiClient } from "./apiClient";

type UploadPurpose = "post-image" | "post-video" | "profile-photo";
type CloudinaryResourceType = "image" | "video";
const CLOUDINARY_SINGLE_UPLOAD_LIMIT = 100 * 1000 * 1000;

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
  deliveryType: "authenticated" | "upload";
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
  form.append("type", signature.deliveryType);

  const uploadUrl =
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/${signature.resourceType}/upload`;
  let response: { data: CloudinaryUploadResponse } | undefined;

  if (
    signature.resourceType === "video" &&
    file.size > CLOUDINARY_SINGLE_UPLOAD_LIMIT
  ) {
    const chunkSize = 8 * 1024 * 1024;
    const chunkCount = Math.ceil(file.size / chunkSize);
    const uploadId = signature.publicId;

    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
      const start = chunkIndex * chunkSize;
      const end = Math.min(start + chunkSize, file.size);
      const chunk = file.slice(start, end);
      const chunkForm = new FormData();
      chunkForm.append("file", chunk, file.name);
      chunkForm.append("api_key", signature.apiKey);
      chunkForm.append("timestamp", String(signature.timestamp));
      chunkForm.append("signature", signature.signature);
      chunkForm.append("asset_folder", signature.folder);
      chunkForm.append("public_id", signature.publicId);
      chunkForm.append("allowed_formats", signature.allowedFormats.join(","));
      chunkForm.append("overwrite", "false");
      chunkForm.append("type", signature.deliveryType);

      const chunkResponse = await axios.post<CloudinaryUploadResponse>(
        uploadUrl,
        chunkForm,
        {
          headers: {
            "Content-Type": "multipart/form-data",
            "X-Requested-With": "XMLHttpRequest",
            "X-Unique-Upload-Id": uploadId,
            "Content-Range": `bytes ${start}-${end - 1}/${file.size}`,
          },
        }
      );
      response = chunkResponse;
      onProgress?.(Math.round((end / file.size) * 100));
    }
  } else {
    response = await axios.post<CloudinaryUploadResponse>(
      uploadUrl,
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
  }

  if (!response) {
    throw new Error("Cloudinary did not return an upload response.");
  }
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
