import mongoose from "mongoose";
import { PortfolioProject } from "./portfolio-project.model.js";
import { Profile } from "../profiles/profile.model.js";
import { User } from "../auth/user.model.js";
import { uploadSocialImage, deleteSocialImage } from "./social.media.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

export async function getPortfolioProjects(req, res) {
  const ownerId = req.validatedQuery.userId || req.auth.sub;
  if (!mongoose.isValidObjectId(ownerId)) {
    throw new ApiError(404, "Profile not found");
  }
  if (ownerId !== req.auth.sub) {
    const [user, profile] = await Promise.all([
      User.findOne({ _id: ownerId, status: "active" }).select("_id"),
      Profile.findOne({ userId: ownerId }).select("visibility"),
    ]);
    if (!user || profile?.visibility === "private") {
      throw new ApiError(404, "Profile not found");
    }
  }
  const projects = await PortfolioProject.find({ ownerId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return successResponse(res, 200, "Portfolio projects loaded", {
    projects: projects.map((project) => ({
      id: project._id.toString(),
      title: project.title,
      description: project.description,
      liveUrl: project.liveUrl,
      repositoryUrl: project.repositoryUrl,
      skills: project.skills,
      screenshots: project.screenshots.map(({ url }) => url),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      isMine: project.ownerId.toString() === req.auth.sub,
    })),
  });
}

export async function createPortfolioProject(req, res) {
  const { title, description, liveUrl, repositoryUrl, skills } =
    req.validatedBody;
  if (req.files.length > 6) {
    throw new ApiError(400, "At most 6 screenshots are allowed");
  }
  const screenshots = [];
  try {
    for (const file of req.files) {
      const uploaded = await uploadSocialImage(
        file,
        "freelancerhub/portfolio"
      );
      if (!uploaded?.secure_url || !uploaded?.public_id) {
        throw new Error("Image upload did not return a valid result");
      }
      screenshots.push({
        url: uploaded.secure_url,
        publicId: uploaded.public_id,
      });
    }
    const project = await PortfolioProject.create({
      ownerId: req.auth.sub,
      title,
      description,
      liveUrl: liveUrl || "",
      repositoryUrl: repositoryUrl || "",
      skills,
      screenshots,
    });

    return successResponse(res, 201, "Portfolio project created", {
      project: {
        id: project.id,
        title: project.title,
        description: project.description,
        liveUrl: project.liveUrl,
        repositoryUrl: project.repositoryUrl,
        skills: project.skills,
        screenshots: project.screenshots.map(({ url }) => url),
        createdAt: project.createdAt,
        isMine: true,
      },
    });
  } catch (error) {
    const cleanupResults = await Promise.allSettled(
      screenshots.map(({ publicId }) => deleteSocialImage(publicId))
    );
    cleanupResults
      .filter((result) => result.status === "rejected")
      .forEach((result) =>
        console.error(
          "Could not clean up an unused portfolio screenshot",
          result.reason
        )
      );
    throw error;
  }
}

export async function updatePortfolioProject(req, res) {
  if (!mongoose.isValidObjectId(req.params.projectId)) {
    throw new ApiError(404, "Portfolio project not found");
  }
  const project = await PortfolioProject.findOneAndUpdate(
    { _id: req.params.projectId, ownerId: req.auth.sub },
    { $set: req.validatedBody },
    { new: true, runValidators: true }
  );
  if (!project) {
    throw new ApiError(404, "Portfolio project not found");
  }
  return successResponse(res, 200, "Portfolio project updated", {
    project: {
      id: project.id,
      title: project.title,
      description: project.description,
      liveUrl: project.liveUrl,
      repositoryUrl: project.repositoryUrl,
      skills: project.skills,
      screenshots: project.screenshots.map(({ url }) => url),
      updatedAt: project.updatedAt,
      isMine: true,
    },
  });
}

export async function deletePortfolioProject(req, res) {
  if (!mongoose.isValidObjectId(req.params.projectId)) {
    throw new ApiError(404, "Portfolio project not found");
  }
  const project = await PortfolioProject.findOneAndDelete({
    _id: req.params.projectId,
    ownerId: req.auth.sub,
  });
  if (!project) {
    throw new ApiError(404, "Portfolio project not found");
  }
  await Promise.all(
    project.screenshots.map(({ publicId }) => deleteSocialImage(publicId))
  );
  return successResponse(res, 200, "Portfolio project deleted");
}
