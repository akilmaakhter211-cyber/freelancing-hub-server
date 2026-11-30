import mongoose from "mongoose";
import { User } from "../auth/user.model.js";
import { Profile } from "../profiles/profile.model.js";
import { Service } from "../services/service.model.js";
import { Project } from "../projects/project.model.js";
import { Review } from "../reviews/review.model.js";
import { HiringRequest } from "./hiring-request.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import { accountRoleQuery } from "../auth/account-roles.js";

function requireValidId(id, resourceName) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(404, `${resourceName} not found`);
  }
}

function personName(person) {
  return person
    ? `${person.firstName} ${person.lastName}`.trim()
    : "FreelancerHub member";
}

function serializeRequest(request, currentUserId, reviewedProjectIds) {
  const project = request.projectId;
  const projectId = project?._id?.toString();

  return {
    id: request._id.toString(),
    status: request.status,
    scope: request.scope,
    serviceTitle: request.serviceTitle,
    pricingType: request.pricingType,
    priceMinor: request.priceMinor,
    budgetMinor: request.budgetMinor,
    estimatedHours: request.estimatedHours,
    currency: request.currency,
    createdAt: request.createdAt,
    client: {
      id: request.clientId?._id?.toString(),
      fullName: personName(request.clientId),
    },
    freelancer: {
      id: request.freelancerId?._id?.toString(),
      fullName: personName(request.freelancerId),
    },
    project: project
      ? {
          id: projectId,
          title: project.title,
          status: project.status,
          completedAt: project.completedAt,
        }
      : null,
    canReview:
      request.clientId?._id?.toString() === currentUserId &&
      project?.status === "Completed" &&
      !reviewedProjectIds.has(projectId),
  };
}

export async function getHiringRequests(req, res) {
  const ownerField =
    req.auth.role === "client" ? "clientId" : "freelancerId";
  const requests = await HiringRequest.find({
    [ownerField]: req.auth.sub,
  })
    .sort({ createdAt: -1, _id: 1 })
    .populate({
      path: "serviceId",
      select: "title pricingType priceMinor currency deliveryDays",
    })
    .populate({
      path: "projectId",
      select: "title status completedAt",
    })
    .populate({ path: "clientId", select: "firstName lastName" })
    .populate({ path: "freelancerId", select: "firstName lastName" })
    .lean();
  const projectIds = requests
    .map((request) => request.projectId?._id)
    .filter(Boolean);
  const reviews = projectIds.length
    ? await Review.find({ projectId: { $in: projectIds } })
        .select("projectId")
        .lean()
    : [];
  const reviewedProjectIds = new Set(
    reviews.map((review) => review.projectId.toString())
  );

  return successResponse(res, 200, "Hiring requests loaded", {
    requests: requests.map((request) =>
      serializeRequest(request, req.auth.sub, reviewedProjectIds)
    ),
  });
}

export async function createHiringRequest(req, res) {
  const { serviceId, scope, estimatedHours } = req.validatedBody;
  const client = await User.findOne({
    _id: req.auth.sub,
    ...accountRoleQuery("client"),
    status: "active",
  }).select("_id");

  if (!client) {
    throw new ApiError(401, "Active client account required");
  }

  const service = await Service.findOne({
    _id: serviceId,
    status: "active",
  }).populate({
    path: "freelancerId",
    match: {
      ...accountRoleQuery("freelancer"),
      status: "active",
    },
    select: "firstName lastName role status",
  });

  if (!service?.freelancerId) {
    throw new ApiError(404, "Active service not found");
  }
  const publicProfile = await Profile.exists({
    userId: service.freelancerId._id,
    visibility: "public",
  });
  if (!publicProfile) {
    throw new ApiError(404, "Active service not found");
  }
  if (service.freelancerId._id.equals(client._id)) {
    throw new ApiError(400, "You cannot hire your own service");
  }
  if (service.pricingType === "hourly" && !estimatedHours) {
    throw new ApiError(400, "Estimated hours are required for hourly services");
  }
  if (service.pricingType === "fixed" && estimatedHours !== undefined) {
    throw new ApiError(400, "Fixed-price requests do not accept estimated hours");
  }

  const existingRequest = await HiringRequest.findOne({
    clientId: client._id,
    serviceId: service._id,
    status: { $in: ["pending", "accepted"] },
  }).select("_id");
  if (existingRequest) {
    throw new ApiError(
      409,
      "You already have an active request for this service"
    );
  }

  const request = await HiringRequest.create({
    clientId: client._id,
    freelancerId: service.freelancerId._id,
    serviceId: service._id,
    serviceTitle: service.title,
    scope,
    pricingType: service.pricingType,
    priceMinor: service.priceMinor,
    budgetMinor:
      service.pricingType === "hourly"
        ? service.priceMinor * estimatedHours
        : service.priceMinor,
    estimatedHours: estimatedHours ?? null,
    currency: service.currency,
  });

  return successResponse(res, 201, "Hiring request sent", {
    id: request.id,
    status: request.status,
  });
}

async function updatePendingRequest(request, status) {
  const updated = await HiringRequest.findOneAndUpdate(
    { _id: request._id, status: "pending" },
    { $set: { status } },
    { new: true }
  );

  if (!updated) {
    throw new ApiError(409, "This hiring request has already been updated");
  }
  return updated;
}

async function acceptRequest(requestId, userId) {
  const session = await mongoose.startSession();
  let project;

  try {
    await session.withTransaction(async () => {
      const request = await HiringRequest.findOne({
        _id: requestId,
        freelancerId: userId,
        status: "pending",
      }).session(session);

      if (!request) {
        throw new ApiError(409, "This hiring request is no longer pending");
      }

      const createdProjects = await Project.create(
        [
          {
            hiringRequestId: request._id,
            serviceId: request.serviceId,
            clientId: request.clientId,
            freelancerId: request.freelancerId,
            title: request.serviceTitle,
            description: request.scope,
            budgetMinor: request.budgetMinor,
            estimatedHours: request.estimatedHours,
            currency: request.currency,
            status: "Active",
          },
        ],
        { session }
      );
      project = createdProjects[0];
      request.status = "accepted";
      request.projectId = project._id;
      await request.save({ session });
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, "This hiring request has already been accepted");
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return project;
}

export async function updateHiringRequest(req, res) {
  requireValidId(req.params.requestId, "Hiring request");
  const { status } = req.validatedBody;
  const request = await HiringRequest.findById(req.params.requestId);

  if (!request) {
    throw new ApiError(404, "Hiring request not found");
  }

  if (status === "accepted") {
    if (
      req.auth.role !== "freelancer" ||
      request.freelancerId.toString() !== req.auth.sub
    ) {
      throw new ApiError(403, "Only the requested freelancer can accept");
    }
    const project = await acceptRequest(request._id, req.auth.sub);
    return successResponse(res, 200, "Request accepted and project created", {
      requestId: request.id,
      projectId: project.id,
    });
  }

  if (status === "declined") {
    if (
      req.auth.role !== "freelancer" ||
      request.freelancerId.toString() !== req.auth.sub
    ) {
      throw new ApiError(403, "Only the requested freelancer can decline");
    }
  } else if (
    req.auth.role !== "client" ||
    request.clientId.toString() !== req.auth.sub
  ) {
    throw new ApiError(403, "Only the requesting client can cancel");
  }

  if (request.status !== "pending") {
    throw new ApiError(409, "Only pending requests can be changed");
  }

  const updated = await updatePendingRequest(request, status);
  return successResponse(res, 200, "Hiring request updated", {
    id: updated.id,
    status: updated.status,
  });
}
