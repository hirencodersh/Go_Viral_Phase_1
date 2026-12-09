import mongoose, { Schema, Types } from "mongoose";

export type UserRole = "fan" | "creator";

interface ProfileRecord {
  user: Types.ObjectId;
  fullName: string;
  username: string;
  profilePhoto: string;
  bio: string;
  roles: UserRole[];
  createdAt: Date;
  updatedAt: Date;
}

const profileSchema = new Schema<ProfileRecord>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 15,
    },
    username: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },
    profilePhoto: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2048,
    },
    bio: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    roles: {
      type: [String],
      enum: ["fan", "creator"],
      default: ["fan"],
      validate: {
        validator: (roles: string[]) =>
          roles.length >= 1 &&
          roles.length <= 2 &&
          new Set(roles).size === roles.length,
        message: "Select one or both supported account types without duplicates.",
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

profileSchema.index({ user: 1 }, { unique: true, name: "profile_user_unique" });
profileSchema.index(
  { username: 1 },
  { unique: true, name: "profile_username_unique" }
);

export const Profile = mongoose.model<ProfileRecord>("Profile", profileSchema);

export const normalizeUserRoles = (roles: UserRole[] | undefined): UserRole[] =>
  roles?.length
    ? Array.from(new Set(roles))
    : ["fan"];
