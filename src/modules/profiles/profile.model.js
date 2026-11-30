import mongoose from "mongoose";

const socialLinksSchema = new mongoose.Schema(
  {
    website: { type: String, trim: true, maxlength: 2048, default: "" },
    linkedIn: { type: String, trim: true, maxlength: 2048, default: "" },
    github: { type: String, trim: true, maxlength: 2048, default: "" },
  },
  { _id: false }
);

const profileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    fullName: { type: String, trim: true, maxlength: 100, default: "" },
    professionalTitle: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },
    bio: { type: String, trim: true, maxlength: 2000, default: "" },
    skills: {
      type: [{ type: String, trim: true, maxlength: 50 }],
      default: [],
    },
    categories: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: [],
    },
    experienceYears: { type: Number, min: 0, max: 70, default: 0 },
    hourlyRateMinor: { type: Number, min: 0, default: 0 },
    currency: {
      type: String,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      default: "USD",
    },
    languages: {
      type: [{ type: String, trim: true, maxlength: 50 }],
      default: [],
    },
    location: { type: String, trim: true, maxlength: 120, default: "" },
    availability: {
      type: String,
      enum: ["available", "limited", "unavailable"],
      default: "available",
    },
    profilePictureUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    coverImageUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    socialLinks: { type: socialLinksSchema, default: () => ({}) },
    visibility: {
      type: String,
      enum: ["public", "private"],
      default: "public",
    },
    showEmail: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Profile =
  mongoose.models.Profile || mongoose.model("Profile", profileSchema);
