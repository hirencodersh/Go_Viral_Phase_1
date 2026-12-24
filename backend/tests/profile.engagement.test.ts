import { EngagementCredit } from "../src/models/EngagementCredit";
import { Follow } from "../src/models/Follow";
import { Post } from "../src/models/Post";
import { Profile, normalizeUserRoles } from "../src/models/Profile";
import { followService } from "../src/services/follow.service";
import { profileService } from "../src/services/profile.service";

jest.mock("../src/models/EngagementCredit", () => ({
  EngagementCredit: { countDocuments: jest.fn() },
}));
jest.mock("../src/models/Follow", () => ({ Follow: { exists: jest.fn() } }));
jest.mock("../src/models/Post", () => ({
  Post: { countDocuments: jest.fn(), aggregate: jest.fn() },
}));
jest.mock("../src/models/PostLike", () => ({ PostLike: { collection: { name: "postlikes" } } }));
jest.mock("../src/models/Profile", () => ({
  Profile: { findOne: jest.fn() },
  normalizeUserRoles: jest.fn((roles) => roles),
}));
jest.mock("../src/services/follow.service", () => ({
  followService: { getCounts: jest.fn() },
}));

const profileUserId = "507f1f77bcf86cd799439011";
const viewerId = "507f1f77bcf86cd799439014";
const profile = {
  fullName: "Taylor Sample",
  username: "taylor.sample",
  profilePhoto: "",
  bio: "",
  roles: ["fan", "creator"],
};

describe("profile engagement totals", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Profile.findOne).mockResolvedValue(profile as never);
    jest.mocked(Post.countDocuments).mockResolvedValue(4 as never);
    jest.mocked(Post.aggregate).mockResolvedValue([{ heat: 1_284 }] as never);
    jest.mocked(Follow.exists).mockResolvedValue(null as never);
    jest.mocked(followService.getCounts).mockResolvedValue({
      followersCount: 5,
      followingCount: 6,
    });
    jest.mocked(EngagementCredit.countDocuments).mockResolvedValue(12 as never);
  });

  it("returns active-post Heat and total Fire actions given", async () => {
    const result = await profileService.getPublicProfile(viewerId, profileUserId);

    expect(result).toMatchObject({ heat: 1_284, firesGiven: 12 });
    expect(Post.aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      { $match: { author: expect.anything(), status: "active" } },
    ]));
    expect(EngagementCredit.countDocuments).toHaveBeenCalledWith({
      userId: expect.anything(),
      type: "fire",
    });
  });

  it("counts Fires Given for the user's own fan profile", async () => {
    jest.mocked(Profile.findOne).mockResolvedValue({
      ...profile,
      roles: ["fan"],
    } as never);

    const result = await profileService.getPublicProfile(profileUserId, profileUserId);

    expect(result.firesGiven).toBe(12);
    expect(result.isOwnProfile).toBe(true);
    expect(normalizeUserRoles).toHaveBeenCalledWith(["fan"]);
  });
});
