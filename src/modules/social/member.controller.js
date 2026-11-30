import mongoose from "mongoose";
import { FriendRequest } from "./friend-request.model.js";
import { Profile } from "../profiles/profile.model.js";
import { User } from "../auth/user.model.js";
import { successResponse } from "../../utils/api-response.js";

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function searchCommunityMembers(req, res) {
  const { q, page, limit } = req.validatedQuery;
  const viewerId = new mongoose.Types.ObjectId(req.auth.sub);
  const pipeline = [
    {
      $match: {
        status: "active",
        _id: { $ne: viewerId },
      },
    },
    {
      $lookup: {
        from: Profile.collection.name,
        localField: "_id",
        foreignField: "userId",
        as: "profile",
      },
    },
    {
      $unwind: {
        path: "$profile",
        preserveNullAndEmptyArrays: true,
      },
    },
    { $match: { "profile.visibility": { $ne: "private" } } },
  ];

  if (q) {
    const queryPattern = { $regex: escapeRegExp(q), $options: "i" };
    pipeline.push({
      $match: {
        $or: [
          { firstName: queryPattern },
          { lastName: queryPattern },
          { "profile.fullName": queryPattern },
          { "profile.professionalTitle": queryPattern },
          { "profile.skills": queryPattern },
        ],
      },
    });
  }

  pipeline.push({
    $facet: {
      members: [
        { $sort: { createdAt: -1, _id: 1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $project: {
            _id: 1,
            createdAt: 1,
            role: 1,
            firstName: 1,
            lastName: 1,
            profile: {
              fullName: "$profile.fullName",
              professionalTitle: "$profile.professionalTitle",
              profilePictureUrl: "$profile.profilePictureUrl",
              location: "$profile.location",
              skills: "$profile.skills",
            },
          },
        },
      ],
      metadata: [{ $count: "total" }],
    },
  });

  const [result] = await User.aggregate(pipeline);
  const records = result?.members || [];
  const total = result?.metadata?.[0]?.total || 0;
  const pairKeys = records.map((member) =>
    [viewerId.toString(), member._id.toString()].sort().join(":")
  );
  const relationships = pairKeys.length
    ? await FriendRequest.find({ pairKey: { $in: pairKeys } })
        .select("pairKey requesterId recipientId status")
        .lean()
    : [];
  const relationshipMap = new Map(
    relationships.map((relationship) => [
      relationship.pairKey,
      relationship,
    ])
  );

  const members = records.map((member) => {
    const pairKey = [viewerId.toString(), member._id.toString()]
      .sort()
      .join(":");
    const relationship = relationshipMap.get(pairKey);
    let friendStatus = relationship?.status || "none";
    if (relationship?.status === "pending") {
      friendStatus = relationship.requesterId.equals(viewerId)
        ? "outgoing"
        : "incoming";
    }

    return {
      id: member._id.toString(),
      name:
        member.profile?.fullName ||
        `${member.firstName} ${member.lastName}`.trim(),
      role: member.role,
      title: member.profile?.professionalTitle || "",
      avatarUrl: member.profile?.profilePictureUrl || "",
      location: member.profile?.location || "",
      skills: member.profile?.skills || [],
      createdAt: member.createdAt,
      friendStatus: {
        status: friendStatus,
        requestId: relationship?._id?.toString() || null,
      },
    };
  });

  return successResponse(res, 200, "Community members loaded", {
    members,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  });
}
