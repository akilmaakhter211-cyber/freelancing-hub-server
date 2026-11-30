import mongoose from "mongoose";
import { User } from "../auth/user.model.js";
import { Profile } from "./profile.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import { deleteSocialImage, uploadProfileImage } from "../social/social.media.js";

function publicProfile(profile) {
  if (!profile) {
    return null;
  }

  const {
    showEmail,
    visibility,
    userId,
    ...publicFields
  } = profile.toObject();

  return publicFields;
}

export async function getMyProfile(req, res) {
  const user = await User.findById(req.auth.sub).select(
    "firstName lastName email role status"
  );
  if (!user || user.status !== "active") {
    throw new ApiError(401, "Authentication required");
  }

  const profile = await Profile.findOneAndUpdate(
    { userId: user.id },
    { $setOnInsert: { userId: user.id } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return successResponse(res, 200, "Profile loaded", {
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: req.auth.role,
    },
    profile,
  });
}


export async function updateMyProfile(req, res) {
  try {
    console.log("========== UPDATE PROFILE START ==========");

    console.log("User ID:", req.auth?.sub);
    console.log("Request Body:", JSON.stringify(req.body, null, 2));
    console.log(
      "Validated Body:",
      JSON.stringify(req.validatedBody, null, 2)
    );

    const profile = await Profile.findOneAndUpdate(
      { userId: req.auth.sub },
      {
        $set: req.validatedBody,
        $setOnInsert: { userId: req.auth.sub },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    console.log("Profile updated successfully:", profile?._id);

    console.log("========== UPDATE PROFILE SUCCESS ==========");

    return successResponse(
      res,
      200,
      "Profile updated successfully",
      { profile }
    );
  } catch (error) {
    console.error("========== UPDATE PROFILE ERROR ==========");
    console.error("Error Name:", error.name);
    console.error("Error Message:", error.message);
    console.error("Error Code:", error.code);
    console.error("Error Stack:", error.stack);

    if (error instanceof mongoose.Error.ValidationError) {
      console.error("Mongoose Validation Details:", error.errors);
    }

    if (error instanceof mongoose.Error.CastError) {
      console.error("Mongoose Cast Error:", error);
    }

    console.error("========== END ERROR ==========");

    throw error;
  }
}

export async function uploadMyProfileImage(req, res) {
  const { kind } = req.params;
  if (!["avatar", "cover"].includes(kind)) {
    throw new ApiError(400, "Image kind must be avatar or cover");
  }
  if (!req.file) {
    throw new ApiError(400, "Choose an image to upload");
  }

  const uploaded = await uploadProfileImage(req.file, kind);
  if (!uploaded?.secure_url || !uploaded?.public_id) {
    throw new Error("Image upload did not return a valid result");
  }

  const field =
    kind === "avatar" ? "profilePictureUrl" : "coverImageUrl";
  try {
    const profile = await Profile.findOneAndUpdate(
      { userId: req.auth.sub },
      {
        $set: { [field]: uploaded.secure_url },
        $setOnInsert: { userId: req.auth.sub },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );
    return successResponse(res, 200, "Profile image updated", {
      kind,
      url: uploaded.secure_url,
      profile,
    });
  } catch (error) {
    await deleteSocialImage(uploaded.public_id).catch((cleanupError) => {
      console.error("Could not clean up an unused profile image", cleanupError);
    });
    throw error;
  }
}

export async function getPublicProfile(req, res) {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) {
    throw new ApiError(404, "Profile not found");
  }

  const user = await User.findOne({
    _id: userId,
    status: "active",
  }).select("firstName lastName email role");
  if (!user) {
    throw new ApiError(404, "Profile not found");
  }

  const profile = await Profile.findOne({ userId: user.id });
  if (profile?.visibility === "private") {
    throw new ApiError(404, "Profile not found");
  }

  const result = {
    id: user.id,
    fullName:
      profile?.fullName ||
      `${user.firstName} ${user.lastName}`.trim(),
    role: user.role,
    profile: publicProfile(profile),
  };

  if (profile?.showEmail) {
    result.email = user.email;
  }

  return successResponse(res, 200, "Profile loaded", result);
}
