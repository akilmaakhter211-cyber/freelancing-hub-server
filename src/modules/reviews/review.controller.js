import mongoose from "mongoose";
import { User } from "../auth/user.model.js";
import { Project } from "../projects/project.model.js";
import { Profile } from "../profiles/profile.model.js";
import { Service } from "../services/service.model.js";
import { Review } from "./review.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import { accountRoleQuery } from "../auth/account-roles.js";

function formatReview(review) {
  const client = review.clientId;
  return {
    id: review._id.toString(),
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt,
    clientName: client
      ? `${client.firstName} ${client.lastName}`.trim()
      : "FreelanceHub client",
  };
}

async function getReviews(filter) {
  const reviews = await Review.find(filter)
    .sort({ createdAt: -1, _id: 1 })
    .limit(50)
    .populate({ path: "clientId", select: "firstName lastName" })
    .lean();

  return reviews.map(formatReview);
}

export async function getFreelancerReviews(req, res) {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    throw new ApiError(404, "Freelancer not found");
  }

  const freelancer = await User.findOne({
    _id: req.params.userId,
    ...accountRoleQuery("freelancer"),
    status: "active",
  }).select("_id");

  if (!freelancer) {
    throw new ApiError(404, "Freelancer not found");
  }

  const publicProfile = await Profile.exists({
    userId: freelancer._id,
    visibility: "public",
  });
  if (!publicProfile) {
    throw new ApiError(404, "Freelancer not found");
  }

  const reviews = await getReviews({ freelancerId: freelancer._id });
  return successResponse(res, 200, "Freelancer reviews loaded", { reviews });
}

export async function getServiceReviews(req, res) {
  if (!mongoose.isValidObjectId(req.params.serviceId)) {
    throw new ApiError(404, "Service not found");
  }

  const service = await Service.findOne({
    _id: req.params.serviceId,
    status: "active",
  }).select("_id");

  if (!service) {
    throw new ApiError(404, "Service not found");
  }
  const publicServiceProfile = await Profile.exists({
    userId: service.freelancerId,
    visibility: "public",
  });
  if (!publicServiceProfile) {
    throw new ApiError(404, "Service not found");
  }

  const reviews = await getReviews({ serviceId: service._id });
  return successResponse(res, 200, "Service reviews loaded", { reviews });
}

export async function createProjectReview(req, res) {
  if (!mongoose.isValidObjectId(req.params.projectId)) {
    throw new ApiError(404, "Completed project not found");
  }

  const project = await Project.findOne({
    _id: req.params.projectId,
    clientId: req.auth.sub,
    status: "Completed",
  });
  if (!project) {
    throw new ApiError(
      404,
      "Only the client of a completed project can leave a review"
    );
  }

  try {
    const [review] = await Review.create([
      {
        projectId: project._id,
        serviceId: project.serviceId,
        clientId: project.clientId,
        freelancerId: project.freelancerId,
        ...req.validatedBody,
      },
    ]);

    return successResponse(
      res,
      201,
      "Review submitted",
      formatReview({ ...review.toObject(), clientId: null })
    );
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, "A review has already been submitted for this project");
    }
    throw error;
  }
}
