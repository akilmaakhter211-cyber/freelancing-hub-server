import mongoose from "mongoose";
import { Milestone } from "./milestone.model.js";
import { Project } from "../projects/project.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import {
  isMilestoneStartEligible,
  milestonePlanMatchesBudget,
} from "./milestone.transitions.js";

function requireValidId(id, resourceName) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(404, `${resourceName} not found`);
  }
}

function serializeMilestone(milestone, role) {
  return {
    id: milestone._id.toString(),
    sequence: milestone.sequence,
    title: milestone.title,
    description: milestone.description,
    amountMinor: milestone.amountMinor,
    currency: milestone.currency,
    dueAt: milestone.dueAt,
    status: milestone.status,
    paymentStatus: milestone.paymentStatus,
    clientReviewNote: milestone.clientReviewNote,
    submissionNote: milestone.submissionNote,
    deliverableUrls: milestone.deliverableUrls,
    paidAt: milestone.paidAt,
    startedAt: milestone.startedAt,
    submittedAt: milestone.submittedAt,
    completedAt: milestone.completedAt,
    actions: {
      canCheckout: role === "client" && milestone.status === "awaiting_payment",
      canStart:
        role === "freelancer" &&
        milestone.status === "ready_to_start" &&
        milestone.paymentStatus === "paid",
      canSubmit:
        role === "freelancer" &&
        ["in_progress", "revision_requested"].includes(milestone.status),
      canReview:
        role === "client" && milestone.status === "submitted",
    },
  };
}

export async function getProjectMilestones(req, res) {
  requireValidId(req.params.projectId, "Project");
  const project = await Project.findOne({
    _id: req.params.projectId,
    $or: [{ clientId: req.auth.sub }, { freelancerId: req.auth.sub }],
  });

  if (!project) {
    throw new ApiError(404, "Project not found");
  }

  const milestones = await Milestone.find({ projectId: project._id })
    .sort({ sequence: 1 })
    .lean();

  return successResponse(res, 200, "Project milestones loaded", {
    project: {
      id: project.id,
      title: project.title,
      budgetMinor: project.budgetMinor,
      currency: project.currency,
      status: project.status,
      milestonePlanStatus: project.milestonePlanStatus,
      milestonePlanChangesNote: project.milestonePlanChangesNote,
      actions: {
        canPropose:
          req.auth.role === "freelancer" &&
          ["not_proposed", "changes_requested"].includes(
            project.milestonePlanStatus
          ),
        canApprovePlan:
          req.auth.role === "client" &&
          project.milestonePlanStatus === "awaiting_client_approval",
      },
    },
    milestones: milestones.map((milestone) =>
      serializeMilestone(milestone, req.auth.role)
    ),
  });
}


export async function proposeMilestones(req, res) {
  let session;

  try {
    console.log("========== PROPOSE MILESTONES START ==========");

    console.log("Project ID:", req.params.projectId);
    console.log("User ID:", req.auth?.sub);
    console.log(
      "Milestone Count:",
      req.validatedBody?.milestones?.length
    );
    console.log(
      "Milestone Data:",
      JSON.stringify(req.validatedBody?.milestones, null, 2)
    );

    requireValidId(req.params.projectId, "Project");

    const { milestones } = req.validatedBody;

    console.log("STEP 1: Starting MongoDB session...");

    session = await mongoose.startSession();

    let proposal;

    console.log("STEP 2: Starting transaction...");

    await session.withTransaction(async () => {
      console.log("STEP 3: Finding project...");

      const project = await Project.findOne({
        _id: req.params.projectId,
        freelancerId: req.auth.sub,
        status: "Active",
      }).session(session);

      if (!project) {
        throw new ApiError(404, "Active project not found");
      }

      console.log("Project Found:", project._id);
      console.log("Project Budget:", project.budgetMinor);

      if (
        !["not_proposed", "changes_requested"].includes(
          project.milestonePlanStatus
        )
      ) {
        throw new ApiError(
          409,
          "Milestone plans can only be proposed or revised when requested"
        );
      }

      console.log("STEP 4: Checking milestone budget...");

      const budgetMatches = milestonePlanMatchesBudget(
        milestones,
        project.budgetMinor
      );

      console.log("Budget Matches:", budgetMatches);

      if (!budgetMatches) {
        throw new ApiError(
          400,
          "Milestone amounts must add up exactly to the project budget"
        );
      }

      console.log("STEP 5: Deleting old milestones...");

      const deleteResult = await Milestone.deleteMany(
        { projectId: project._id },
        { session }
      );

      console.log("Deleted Milestones:", deleteResult.deletedCount);

      console.log("STEP 6: Creating new milestones...");

      const milestoneDocuments = milestones.map((milestone, index) => ({
        projectId: project._id,
        sequence: index + 1,
        title: milestone.title,
        description: milestone.description,
        amountMinor: milestone.amountMinor,
        currency: project.currency,
        dueAt: milestone.dueAt,
        status: "awaiting_client_approval",
      }));

      console.log(
        "Milestone Documents:",
        JSON.stringify(milestoneDocuments, null, 2)
      );

      const created = await Milestone.create(
        milestoneDocuments,
        { session,
          ordered: true,
         }
      );

      console.log("Created Milestone Count:", created.length);

      project.milestonePlanStatus = "awaiting_client_approval";
      project.milestonePlanChangesNote = "";

      console.log("STEP 7: Saving project...");

      await project.save({ session });

      proposal = created;

      console.log("Transaction callback completed successfully.");
    });

    console.log("========== PROPOSE MILESTONES SUCCESS ==========");

    return successResponse(
      res,
      201,
      "Milestone plan sent for client approval",
      {
        milestones: proposal.map((milestone) =>
          serializeMilestone(milestone, req.auth.role)
        ),
      }
    );
  } catch (error) {
    console.error("========== PROPOSE MILESTONES ERROR ==========");
    console.error("Error Name:", error.name);
    console.error("Error Message:", error.message);
    console.error("Error Code:", error.code);
    console.error("Error Code Name:", error.codeName);
    console.error("MongoDB Key Value:", error.keyValue);
    console.error("MongoDB Key Pattern:", error.keyPattern);
    console.error("Validation Errors:", error.errors);
    console.error("Error Stack:", error.stack);
    console.error("========== END PROPOSE MILESTONES ERROR ==========");

    throw error;
  } finally {
    if (session) {
      await session.endSession();
      console.log("MongoDB session ended.");
    }
  }
}


export async function approveMilestonePlan(req, res) {
  requireValidId(req.params.projectId, "Project");
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const project = await Project.findOne({
        _id: req.params.projectId,
        clientId: req.auth.sub,
        status: "Active",
        milestonePlanStatus: "awaiting_client_approval",
      }).session(session);

      if (!project) {
        throw new ApiError(409, "There is no milestone plan awaiting approval");
      }

      const milestones = await Milestone.find({ projectId: project._id })
        .sort({ sequence: 1 })
        .session(session);

      if (!milestonePlanMatchesBudget(milestones, project.budgetMinor)) {
        throw new ApiError(
          409,
          "The milestone plan no longer matches the project budget"
        );
      }

      for (const [index, milestone] of milestones.entries()) {
        milestone.status = index === 0 ? "awaiting_payment" : "locked";
        await milestone.save({ session });
      }

      project.milestonePlanStatus = "approved";
      project.milestonePlanApprovedAt = new Date();
      project.milestonePlanChangesNote = "";
      await project.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return successResponse(
    res,
    200,
    "Milestone plan approved; the first milestone is ready for payment"
  );
}

export async function requestMilestonePlanChanges(req, res) {
  requireValidId(req.params.projectId, "Project");
  const project = await Project.findOneAndUpdate(
    {
      _id: req.params.projectId,
      clientId: req.auth.sub,
      status: "Active",
      milestonePlanStatus: "awaiting_client_approval",
    },
    {
      $set: {
        milestonePlanStatus: "changes_requested",
        milestonePlanChangesNote: req.validatedBody.note,
      },
    },
    { new: true }
  );

  if (!project) {
    throw new ApiError(409, "There is no milestone plan awaiting review");
  }

  return successResponse(res, 200, "Changes requested from the freelancer");
}

async function findMilestoneForProject(milestoneId, userId, role) {
  requireValidId(milestoneId, "Milestone");
  const milestone = await Milestone.findById(milestoneId);

  if (!milestone) {
    throw new ApiError(404, "Milestone not found");
  }

  const participantField = role === "client" ? "clientId" : "freelancerId";
  const project = await Project.findOne({
    _id: milestone.projectId,
    [participantField]: userId,
    status: "Active",
  });

  if (!project) {
    throw new ApiError(404, "Milestone not found");
  }

  return { milestone, project };
}

export async function startMilestone(req, res) {
  const { milestone, project } = await findMilestoneForProject(
    req.params.milestoneId,
    req.auth.sub,
    "freelancer"
  );
  const previousMilestones = await Milestone.find({
    projectId: project._id,
    sequence: { $lt: milestone.sequence },
  })
    .select("status paymentStatus")
    .lean();

  if (!isMilestoneStartEligible(milestone, previousMilestones)) {
    throw new ApiError(
      409,
      "A milestone can start only after its payment is confirmed and all earlier milestones are complete"
    );
  }

  const started = await Milestone.findOneAndUpdate(
    {
      _id: milestone._id,
      status: "ready_to_start",
      paymentStatus: "paid",
    },
    { $set: { status: "in_progress", startedAt: new Date() } },
    { new: true }
  );

  if (!started) {
    throw new ApiError(409, "This milestone is no longer ready to start");
  }

  return successResponse(res, 200, "Milestone started", {
    id: started.id,
    status: started.status,
  });
}

export async function submitMilestone(req, res) {
  const { milestone } = await findMilestoneForProject(
    req.params.milestoneId,
    req.auth.sub,
    "freelancer"
  );
  const submitted = await Milestone.findOneAndUpdate(
    {
      _id: milestone._id,
      status: { $in: ["in_progress", "revision_requested"] },
      paymentStatus: "paid",
    },
    {
      $set: {
        status: "submitted",
        submissionNote: req.validatedBody.submissionNote,
        deliverableUrls: req.validatedBody.deliverableUrls,
        submittedAt: new Date(),
        clientReviewNote: "",
      },
    },
    { new: true }
  );

  if (!submitted) {
    throw new ApiError(409, "Only an active, paid milestone can be submitted");
  }

  return successResponse(res, 200, "Milestone work submitted", {
    id: submitted.id,
    status: submitted.status,
  });
}

export async function approveMilestone(req, res) {
  requireValidId(req.params.milestoneId, "Milestone");
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const milestone = await Milestone.findById(req.params.milestoneId).session(
        session
      );
      if (!milestone) {
        throw new ApiError(404, "Milestone not found");
      }

      const project = await Project.findOne({
        _id: milestone.projectId,
        clientId: req.auth.sub,
        status: "Active",
        milestonePlanStatus: "approved",
      }).session(session);
      if (!project) {
        throw new ApiError(404, "Milestone not found");
      }
      if (
        milestone.status !== "submitted" ||
        milestone.paymentStatus !== "paid"
      ) {
        throw new ApiError(409, "Only paid submitted work can be approved");
      }

      milestone.status = "completed";
      milestone.completedAt = new Date();
      await milestone.save({ session });

      await Milestone.updateOne(
        {
          projectId: project._id,
          sequence: milestone.sequence + 1,
          status: "locked",
          paymentStatus: "unpaid",
        },
        { $set: { status: "awaiting_payment" } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return successResponse(
    res,
    200,
    "Milestone approved; the next milestone is ready for payment"
  );
}

export async function requestMilestoneRevision(req, res) {
  requireValidId(req.params.milestoneId, "Milestone");
  const milestone = await Milestone.findById(req.params.milestoneId);
  if (!milestone) {
    throw new ApiError(404, "Milestone not found");
  }

  const project = await Project.findOne({
    _id: milestone.projectId,
    clientId: req.auth.sub,
    status: "Active",
    milestonePlanStatus: "approved",
  });
  if (!project) {
    throw new ApiError(404, "Milestone not found");
  }

  const updated = await Milestone.findOneAndUpdate(
    {
      _id: milestone._id,
      status: "submitted",
      paymentStatus: "paid",
    },
    {
      $set: {
        status: "revision_requested",
        clientReviewNote: req.validatedBody.note,
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new ApiError(409, "Only submitted work can be sent for revision");
  }

  return successResponse(res, 200, "Revision requested", {
    id: updated.id,
    status: updated.status,
  });
}
