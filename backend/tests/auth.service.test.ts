import { authService } from "../src/services/auth.service";
import { User } from "../src/models/User";
import { Profile } from "../src/models/Profile";
import { AGE_RESTRICTION_MESSAGE } from "../src/utils/age";

jest.mock("bcryptjs", () => ({
  hash: jest.fn(),
  compare: jest.fn().mockResolvedValue(true),
}));

jest.mock("../src/models/User", () => ({
  User: {
    findOne: jest.fn(),
    create: jest.fn(),
  },
}));

jest.mock("../src/models/Profile", () => ({
  Profile: {
    findOne: jest.fn(),
    create: jest.fn(),
  },
  normalizeUserRoles: (roles: string[] | undefined) => roles?.length ? roles : ["fan"],
}));

describe("Registration age enforcement", () => {
  it("rejects under-18 registration before querying or creating a user", async () => {
    const today = new Date();
    const birthDate = `${today.getUTCFullYear() - 17}-${String(today.getUTCMonth() + 1).padStart(2, "0")}-${String(today.getUTCDate()).padStart(2, "0")}`;

    await expect(
      authService.register({
        fullName: "Taylor Sample",
        username: "taylor.sample",
        email: "taylor@example.com",
        dateOfBirth: birthDate,
        password: "Passw0rd!",
        confirmPassword: "Passw0rd!",
        termsAccepted: true,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      message: AGE_RESTRICTION_MESSAGE,
    });

    expect(User.findOne).not.toHaveBeenCalled();
    expect(User.create).not.toHaveBeenCalled();
  });
});

describe("Login identifier lookup", () => {
  it("finds the account by profile username before checking its password", async () => {
    process.env.JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
    const accountId = { toString: () => "507f1f77bcf86cd799439011" };
    const account = {
      _id: accountId,
      email: "taylor@example.com",
      emailVerified: true,
      dateOfBirth: new Date("1990-05-12T00:00:00.000Z"),
      password: "stored-password-hash",
    };
    const profile = {
      user: accountId,
      fullName: "Taylor Sample",
      username: "taylor.sample",
      profilePhoto: "",
      bio: "",
      roles: ["creator"],
    };
    (Profile.findOne as jest.Mock)
      .mockReturnValueOnce({ select: jest.fn().mockResolvedValue({ user: accountId }) })
      .mockResolvedValueOnce(profile);
    (User.findOne as jest.Mock).mockReturnValue({
      select: jest.fn().mockResolvedValue(account),
    });

    const result = await authService.login({
      email: "Taylor.Sample",
      password: "Passw0rd!",
      rememberMe: false,
    });

    expect(Profile.findOne).toHaveBeenNthCalledWith(1, { username: "taylor.sample" });
    expect(User.findOne).toHaveBeenCalledWith({ _id: accountId });
    expect(result.user).toMatchObject({ email: account.email, username: profile.username });
  });
});
