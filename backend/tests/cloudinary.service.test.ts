import { v2 as cloudinary } from "cloudinary";
import {
  createUploadSignature,
  verifyUploadedAsset,
} from "../src/services/cloudinary.service";

const userId = "507f1f77bcf86cd799439011";
const apiSecret = "cloudinary-test-secret";
const publicId =
  "social-media-platform/507f1f77bcf86cd799439011/posts/6f47da28-7d82-4c64-a8aa-74df8b1e9024";
const secureUrl =
  "https://res.cloudinary.com/test-cloud/image/upload/social-media-platform/507f1f77bcf86cd799439011/posts/6f47da28-7d82-4c64-a8aa-74df8b1e9024.png";

describe("Cloudinary media uploads", () => {
  let resource: jest.SpyInstance;
  let destroy: jest.SpyInstance;
  const previousEnvironment = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  };

  beforeEach(() => {
    process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
    process.env.CLOUDINARY_API_KEY = "test-key";
    process.env.CLOUDINARY_API_SECRET = apiSecret;
    resource = jest.spyOn(cloudinary.api, "resource");
    destroy = jest.spyOn(cloudinary.uploader, "destroy");
  });

  afterEach(() => {
    resource.mockRestore();
    destroy.mockRestore();
    if (previousEnvironment.cloudName === undefined) {
      delete process.env.CLOUDINARY_CLOUD_NAME;
    } else {
      process.env.CLOUDINARY_CLOUD_NAME = previousEnvironment.cloudName;
    }
    if (previousEnvironment.apiKey === undefined) {
      delete process.env.CLOUDINARY_API_KEY;
    } else {
      process.env.CLOUDINARY_API_KEY = previousEnvironment.apiKey;
    }
    if (previousEnvironment.apiSecret === undefined) {
      delete process.env.CLOUDINARY_API_SECRET;
    } else {
      process.env.CLOUDINARY_API_SECRET = previousEnvironment.apiSecret;
    }
  });

  it("signs a user-scoped image upload without exposing the API secret", () => {
    const signature = createUploadSignature(userId, "post-image");

    expect(signature).toMatchObject({
      cloudName: "test-cloud",
      apiKey: "test-key",
      folder: `social-media-platform/${userId}/posts`,
      allowedFormats: ["jpg", "jpeg", "png", "webp"],
      resourceType: "image",
      deliveryType: "authenticated",
      maxBytes: 10 * 1024 * 1024,
    });
    expect(signature.publicId).toMatch(
      new RegExp(`^social-media-platform/${userId}/posts/[\\w-]+$`)
    );
    expect(signature.signature).toHaveLength(40);
    expect(signature).not.toHaveProperty("apiSecret");
  });

  it("reports missing Cloudinary variable names without exposing values", () => {
    delete process.env.CLOUDINARY_API_SECRET;
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() => createUploadSignature(userId, "post-image")).toThrow(
      "Media uploads are not configured"
    );
    expect(errorLog).toHaveBeenCalledWith(
      "Cloudinary media uploads are not configured. Missing:",
      "CLOUDINARY_API_SECRET"
    );
    errorLog.mockRestore();
  });

  it("accepts only an existing asset in the user's Cloudinary folder", async () => {
    resource.mockResolvedValue({
      public_id: publicId,
      asset_folder: `social-media-platform/${userId}/posts`,
      resource_type: "image",
      secure_url: secureUrl,
      format: "png",
      bytes: 1024,
    });

    await expect(
      verifyUploadedAsset(userId, "post-image", publicId, secureUrl)
    ).resolves.toBe(secureUrl);
    expect(resource).toHaveBeenCalledWith(publicId, {
      resource_type: "image",
      type: "authenticated",
    });
  });

  it("rejects assets outside the authenticated user's folder", async () => {
    resource.mockResolvedValue({
      public_id:
        "social-media-platform/another-user/posts/6f47da28-7d82-4c64-a8aa-74df8b1e9024",
      resource_type: "image",
      secure_url: secureUrl,
      format: "png",
      bytes: 1024,
    });

    await expect(
      verifyUploadedAsset(userId, "post-image", publicId, secureUrl)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(destroy).not.toHaveBeenCalled();
  });

  it("accepts videos longer than five minutes and without duration metadata", async () => {
    const videoPublicId =
      "social-media-platform/507f1f77bcf86cd799439011/posts/video";
    const videoUrl =
      "https://res.cloudinary.com/test-cloud/video/upload/social-media-platform/507f1f77bcf86cd799439011/posts/video.mp4";
    resource.mockResolvedValue({
      public_id: videoPublicId,
      resource_type: "video",
      secure_url: videoUrl,
      format: "mp4",
      bytes: 100 * 1024 * 1024,
      duration: 900,
    });

    await expect(
      verifyUploadedAsset(userId, "post-video", videoPublicId, videoUrl)
    ).resolves.toBe(videoUrl);

    resource.mockResolvedValue({
      public_id: videoPublicId,
      resource_type: "video",
      secure_url: videoUrl,
      format: "mp4",
      bytes: 100 * 1024 * 1024,
    });

    await expect(
      verifyUploadedAsset(userId, "post-video", videoPublicId, videoUrl)
    ).resolves.toBe(videoUrl);
    expect(destroy).not.toHaveBeenCalled();
  });

  it("accepts a numeric-string duration returned for a valid video", async () => {
    const videoPublicId =
      "social-media-platform/507f1f77bcf86cd799439011/posts/short-video";
    const videoUrl =
      "https://res.cloudinary.com/test-cloud/video/upload/social-media-platform/507f1f77bcf86cd799439011/posts/short-video.mp4";
    resource.mockResolvedValue({
      public_id: videoPublicId,
      resource_type: "video",
      secure_url: videoUrl,
      format: "mp4",
      bytes: 19 * 1024 * 1024,
      duration: "15.424",
    });

    await expect(
      verifyUploadedAsset(userId, "post-video", videoPublicId, videoUrl)
    ).resolves.toBe(videoUrl);
    expect(destroy).not.toHaveBeenCalled();
  });

  it("removes Cloudinary assets that exceed the signed purpose's size limit", async () => {
    resource.mockResolvedValue({
      public_id: publicId,
      asset_folder: `social-media-platform/${userId}/posts`,
      resource_type: "image",
      secure_url: secureUrl,
      format: "png",
      bytes: 11 * 1024 * 1024,
    });
    destroy.mockResolvedValue({ result: "ok" });

    await expect(
      verifyUploadedAsset(userId, "post-image", publicId, secureUrl)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(destroy).toHaveBeenCalledWith(publicId, {
      resource_type: "image",
      type: "authenticated",
      invalidate: true,
    });
  });
});
