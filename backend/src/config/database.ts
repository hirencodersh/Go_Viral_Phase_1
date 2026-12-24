
import mongoose from "mongoose";
import { migrateLegacyProfiles } from "./migrateLegacyProfiles";
import { Post } from "../models/Post";
import { Profile } from "../models/Profile";
import { User } from "../models/User";
import { EngagementCredit } from "../models/EngagementCredit";
import { VideoWatchState } from "../models/VideoWatchState";

const connectDB = async (): Promise<void> => {
  const mongoURI = process.env.MONGO_URI?.trim();

  if (!mongoURI) {
    throw new Error("MONGO_URI is missing from environment variables");
  }

  await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 10000 });
  await Promise.all([
    User.init(),
    Profile.init(),
    Post.init(),
    EngagementCredit.init(),
    VideoWatchState.init(),
  ]);
  // Users created before email verification existed already completed the
  // previous registration flow, so preserve their access during rollout.
  await User.updateMany(
    { emailVerified: { $exists: false } },
    { $set: { emailVerified: true } }
  );
  await migrateLegacyProfiles();

  console.log("MongoDB connected successfully!");
  console.log(`Database: ${mongoose.connection.name}`);
};

export default connectDB;
