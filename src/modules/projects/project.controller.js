import mongoose from "mongoose";
import { HiringRequest } from "../hiring/hiring-request.model.js";
import { Project } from "./project.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

function projectSummary(project) {
  const projectObject = project.toObject
    ? project.toObject()
    : project;
  const client = projectObject.clientId;
  const freelancer = projectObject.freelancerId;

  return {
    id: projectObject._id.toString(),
    title: projectObject.title,
    description: projectObject.description,
    client: `${client?.firstName || ""} ${client?.lastName || ""}`.trim(),
    freelancer: `${freelancer?.firstName || ""} ${freelancer?.lastName || ""}`.trim(),
    budgetMinor: projectObject.budgetMinor,
    budget: projectObject.budgetMinor / 100,
    currency: projectObject.currency,
    milestonePlanStatus: projectObject.milestonePlanStatus || "not_proposed",
    estimatedHours: projectObject.estimatedHours,
    status: projectObject.status === "Active" ? "In Progress" : projectObject.status,
    progress: projectObject.status === "Completed" ? 100 : null,
    deadline: "",
    createdAt: projectObject.createdAt,
  };
}

function projectParticipantFilter(projectId, userId) {
  return {
    _id: projectId,
    $or: [{ clientId: userId }, { freelancerId: userId }],
  };
}

export async function getProjects(req, res) {
  const ownerField =
    req.auth.role === "client" ? "clientId" : "freelancerId";
  const projects = await Project.find({ [ownerField]: req.auth.sub })
    .sort({ createdAt: -1, _id: 1 })
    .populate({ path: "clientId", select: "firstName lastName" })
    .populate({ path: "freelancerId", select: "firstName lastName" });

  return successResponse(res, 200, "Projects loaded", {
    projects: projects.map(projectSummary),
  });
}

export async function getProjectById(req, res) {
  if (!mongoose.isValidObjectId(req.params.projectId)) {
    throw new ApiError(404, "Project not found");
  }

  const project = await Project.findOne(
    projectParticipantFilter(req.params.projectId, req.auth.sub)
  )
    .populate({ path: "clientId", select: "firstName lastName" })
    .populate({ path: "freelancerId", select: "firstName lastName" });

  if (!project) {
    throw new ApiError(404, "Project not found");
  }

  return successResponse(res, 200, "Project loaded", projectSummary(project));
}

export async function completeProject(req, res) {
  if (!mongoose.isValidObjectId(req.params.projectId)) {
    throw new ApiError(404, "Project not found");
  }

  const session = await mongoose.startSession();
  let completedProject;

  try {
    await session.withTransaction(async () => {
      const project = await Project.findOne({
        _id: req.params.projectId,
        clientId: req.auth.sub,
        status: "Active",
      }).session(session);

      if (!project) {
        throw new ApiError(
          409,
          "Only the client can complete an active project"
        );
      }

      const milestoneCount = await Milestone.countDocuments({
        projectId: project._id,
      }).session(session);
      if (milestoneCount > 0) {
        const unfinishedMilestone = await Milestone.exists({
          projectId: project._id,
          $or: [
            { status: { $ne: "completed" } },
            { paymentStatus: { $ne: "paid" } },
          ],
        }).session(session);

        if (unfinishedMilestone) {
          throw new ApiError(
            409,
            "All milestones must be completed and paid before closing the project"
          );
        }
      }

      project.status = "Completed";
      project.completedAt = new Date();
      await project.save({ session });

      const hiringRequest = await HiringRequest.findOne({
        projectId: project._id,
        status: "accepted",
      }).session(session);
      if (!hiringRequest) {
        throw new ApiError(409, "Linked hiring request is not active");
      }

      hiringRequest.status = "completed";
      await hiringRequest.save({ session });
      completedProject = project;
    });
  } finally {
    await session.endSession();
  }

  return successResponse(
    res,
    200,
    "Project marked complete; the client may now leave a review",
    { id: completedProject.id, status: completedProject.status }
  );
}
