import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { profileService } from "../src/services/profile.service";
import {
  createUploadSignature,
  destroyUploadedAsset,
  verifyUploadedAsset,
} from "../src/services/cloudinary.service";
import { processProfilePhoto } from "../src/services/profilePhotoProcessor";
import { Profile } from "../src/models/Profile";

jest.mock("../src/services/profile.service", () => ({
  profileService: {
    getProfile: jest.fn(),
    updateProfile: jest.fn(),
    updateRoles: jest.fn(),
    updatePhoto: jest.fn(),
  },
}));

jest.mock("../src/services/cloudinary.service", () => ({
  createUploadSignature: jest.fn(),
  verifyUploadedAsset: jest.fn(),
  destroyUploadedAsset: jest.fn(),
}));

jest.mock("../src/services/profilePhotoProcessor", () => ({
  processProfilePhoto: jest.fn().mockResolvedValue({
    secureUrl: "https://res.cloudinary.com/test-cloud/image/upload/profile/processed.webp",
    publicId: "processed-profile-photo",
  }),
}));

jest.mock("../src/models/Profile", () => ({
  Profile: {
    findOne: jest.fn(),
  },
}));

const service = jest.mocked(profileService);
const findProfileMock = Profile.findOne as jest.Mock;
const cloudinaryService = jest.mocked({
  createUploadSignature,
  verifyUploadedAsset,
  destroyUploadedAsset,
});
const secret = "test-secret-with-more-than-thirty-two-characters";
const mediaUrl =
  "https://res.cloudinary.com/test-cloud/image/upload/profile/photo.png";
const mediaPublicId = "709c6a9c-9a65-4de5-9a45-19eac9d95df1";
const today = new Date();
const underageDob = `${today.getUTCFullYear() - 17}-${String(today.getUTCMonth() + 1).padStart(2, "0")}-${String(today.getUTCDate()).padStart(2, "0")}`;
const profile = {
  _id: "507f1f77bcf86cd799439011",
  fullName: "Taylor Sample",
  username: "taylor.sample",
  email: "taylor@example.com",
  profilePhoto: "",
  bio: "Hello",
  roles: ["fan"] as ("fan" | "creator")[],
};

describe("User profile and role API", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.JWT_SECRET = secret;
    jest.clearAllMocks();
    cloudinaryService.verifyUploadedAsset.mockResolvedValue(mediaUrl);
    findProfileMock.mockReturnValue({
      select: jest.fn().mockResolvedValue(profile),
    });
  });

  const cookie = () =>
    `social_access_token=${jwt.sign({ sub: profile._id, dob: "1990-05-12" }, secret, { expiresIn: "1h" })}`;

  it("rejects unauthenticated profile access", async () => {
    const response = await request(app).get("/api/users/profile");
    expect(response.status).toBe(401);
  });

  it("blocks underage authenticated users from profile endpoints", async () => {
    const token = jwt.sign({ sub: profile._id, dob: underageDob }, secret, { expiresIn: "1h" });
    const response = await request(app)
      .get("/api/users/profile")
      .set("Cookie", `social_access_token=${token}`);

    expect(response.status).toBe(403);
    expect(response.body.message).toBe("You must be at least 18 years old to use Socially.");
    expect(service.getProfile).not.toHaveBeenCalled();
  });

  it("returns the logged-in user's profile", async () => {
    service.getProfile.mockResolvedValue(profile);
    const response = await request(app).get("/api/users/profile").set("Cookie", cookie());
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(profile);
  });

  it("updates full name, username, and bio", async () => {
    const updated = {
      ...profile,
      fullName: "Taylor Updated",
      username: "taylor.updated",
      bio: "Updated bio",
    };
    service.updateProfile.mockResolvedValue(updated);
    const response = await request(app)
      .put("/api/users/profile")
      .set("Cookie", cookie())
      .send({ fullName: "Taylor Updated", username: "Taylor.Updated", bio: "Updated bio" });
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(updated);
    expect(service.updateProfile).toHaveBeenCalledWith(profile._id, {
      fullName: "Taylor Updated",
      username: "taylor.updated",
      bio: "Updated bio",
    });
  });

  it("updates to exactly one account type", async () => {
    const updated = { ...profile, roles: ["creator"] as ("fan" | "creator")[] };
    service.updateRoles.mockResolvedValue(updated);
    const response = await request(app)
      .patch("/api/users/roles")
      .set("Cookie", cookie())
      .send({ roles: ["creator"], contentPolicyConfirmed: true });
    expect(response.status).toBe(200);
    expect(service.updateRoles).toHaveBeenCalledWith(
      profile._id,
      ["creator"],
      true,
      expect.any(String)
    );
  });

  it("allows selecting Fan and Creator account types together", async () => {
    const response = await request(app)
      .patch("/api/users/roles")
      .set("Cookie", cookie())
      .send({ roles: ["fan", "creator"], contentPolicyConfirmed: true });
    expect(response.status).toBe(200);
    expect(service.updateRoles).toHaveBeenCalledWith(
      profile._id,
      ["fan", "creator"],
      true,
      expect.any(String)
    );
  });

  it("creates an authenticated upload signature for the requested purpose", async () => {
    findProfileMock.mockReturnValue({
      select: jest.fn().mockResolvedValue({ roles: ["creator"] }),
    });
    cloudinaryService.createUploadSignature.mockReturnValue({
      cloudName: "test-cloud",
      apiKey: "test-key",
      timestamp: 1,
      signature: "signed-value",
      folder: `social-media-platform/${profile._id}/posts`,
      publicId: mediaPublicId,
      allowedFormats: ["jpg", "png", "webp"],
      maxBytes: 50 * 1024 * 1024,
      resourceType: "image",
      deliveryType: "authenticated",
    });

    const response = await request(app)
      .post("/api/uploads/signature")
      .set("Cookie", cookie())
      .send({ purpose: "post-image" });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      cloudName: "test-cloud",
      publicId: mediaPublicId,
      resourceType: "image",
    });
    expect(cloudinaryService.createUploadSignature).toHaveBeenCalledWith(
      profile._id,
      "post-image"
    );
  });

  it("allows fans to sign profile photos but not post media", async () => {
    findProfileMock.mockReturnValue({
      select: jest.fn().mockResolvedValue(profile),
    });

    const postSignature = await request(app)
      .post("/api/uploads/signature")
      .set("Cookie", cookie())
      .send({ purpose: "post-image" });
    const photoSignature = await request(app)
      .post("/api/uploads/signature")
      .set("Cookie", cookie())
      .send({ purpose: "profile-photo" });

    expect(postSignature.status).toBe(403);
    expect(photoSignature.status).toBe(200);
  });

  it("validates Cloudinary profile photos before saving their URL", async () => {
    const processedUrl = "https://res.cloudinary.com/test-cloud/image/upload/profile/processed.webp";
    const updated = { ...profile, profilePhoto: processedUrl };
    service.updatePhoto.mockResolvedValue(updated);

    const response = await request(app)
      .post("/api/users/profile/photo")
      .set("Cookie", cookie())
      .send({ mediaUrl, mediaPublicId });

    expect(response.status).toBe(200);
    expect(response.body.data.profilePhoto).toBe(processedUrl);
    expect(cloudinaryService.verifyUploadedAsset).toHaveBeenCalledWith(
      profile._id,
      "profile-photo",
      mediaPublicId,
      mediaUrl
    );
    expect(processProfilePhoto).toHaveBeenCalledWith(profile._id, mediaPublicId, mediaUrl);
    expect(service.updatePhoto).toHaveBeenCalledWith(profile._id, processedUrl);
  });

  it("rejects empty roles", async () => {
    const response = await request(app)
      .patch("/api/users/roles")
      .set("Cookie", cookie())
      .send({ roles: [] });
    expect(response.status).toBe(400);
    expect(service.updateRoles).not.toHaveBeenCalled();
  });

  it("rejects invalid and duplicate roles", async () => {
    const invalid = await request(app)
      .patch("/api/users/roles")
      .set("Cookie", cookie())
      .send({ roles: ["admin"] });
    const duplicate = await request(app)
      .patch("/api/users/roles")
      .set("Cookie", cookie())
      .send({ roles: ["fan", "fan"] });
    expect(invalid.status).toBe(400);
    expect(duplicate.status).toBe(400);
  });
});
