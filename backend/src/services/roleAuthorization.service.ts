import { Profile } from "../models/Profile";
import { AppError } from "../utils/AppError";

export const assertCreatorRole = async (userId: string): Promise<void> => {
  const profile = await Profile.findOne({ user: userId }).select("roles");
  if (!profile?.roles.includes("creator")) {
    throw new AppError(403, "Creator account required to publish posts.");
  }
};
