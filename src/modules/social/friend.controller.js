import mongoose from "mongoose";
import { FriendRequest } from "./friend-request.model.js";
import { Notification } from "./notification.model.js";
import { createNotification } from "./notification.service.js";
import { Profile } from "../profiles/profile.model.js";
import { User } from "../auth/user.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

async function findPublicUser(userId) {
  if (!mongoose.isValidObjectId(userId)) {
    throw new ApiError(404, "User not found");
  }
  const user = await User.findOne({ _id: userId, status: "active" })
    .select("firstName lastName role")
    .lean();
  const profile = user
    ? await Profile.findOne({ userId: user._id }).lean()
    : null;
  if (!user || profile?.visibility === "private") {
    throw new ApiError(404, "User not found");
  }
  return { user, profile };
}

function memberSummary(user, profile) {
  return {
    id: user._id.toString(),
    name:
      profile?.fullName ||
      `${user.firstName} ${user.lastName}`.trim(),
    role: user.role,
    title: profile?.professionalTitle || "",
    avatarUrl: profile?.profilePictureUrl || "",
  };
}

export async function getFriendStatus(req, res) {
  const viewerId = req.auth.sub;
  const otherId = req.params.userId;
  if (!mongoose.isValidObjectId(otherId)) {
    throw new ApiError(404, "User not found");
  }
  if (viewerId === otherId) {
    return successResponse(res, 200, "Friend status loaded", {
      status: "self",
      requestId: null,
    });
  }
  await findPublicUser(otherId);

  const request = await FriendRequest.findOne({
    $or: [
      { requesterId: viewerId, recipientId: otherId },
      { requesterId: otherId, recipientId: viewerId },
    ],
  })
    .sort({ updatedAt: -1 })
    .lean();
  if (!request) {
    return successResponse(res, 200, "Friend status loaded", {
      status: "none",
      requestId: null,
    });
  }

  let status = request.status;
  if (request.status === "pending") {
    status =
      request.requesterId.toString() === viewerId
        ? "outgoing"
        : "incoming";
  }

  return successResponse(res, 200, "Friend status loaded", {
    status,
    requestId: request._id.toString(),
  });
}

export async function sendFriendRequest(req, res) {
  const requesterId = new mongoose.Types.ObjectId(req.auth.sub);
  const recipientId = new mongoose.Types.ObjectId(req.params.userId);
  if (recipientId.equals(requesterId)) {
    throw new ApiError(400, "You cannot send yourself a friend request");
  }
  await findPublicUser(recipientId);
  const pairKey = [
    requesterId.toString(),
    recipientId.toString(),
  ].sort().join(":");

  const existing = await FriendRequest.findOne({ pairKey });
  if (existing?.status === "accepted") {
    throw new ApiError(409, "You are already friends");
  }
  if (existing?.status === "pending") {
    if (existing.requesterId.equals(requesterId)) {
      throw new ApiError(409, "Friend request already sent");
    }
    existing.status = "accepted";
    existing.respondedAt = new Date();
    await existing.save();
    await createNotification({
      recipientId: existing.requesterId,
      actorId: requesterId,
      type: "friend_accepted",
      friendRequestId: existing._id,
    });
    return successResponse(res, 200, "Friend request accepted", {
      status: "accepted",
    });
  }
  if (existing?.status === "declined") {
    existing.requesterId = requesterId;
    existing.recipientId = recipientId;
    existing.status = "pending";
    existing.respondedAt = null;
    await existing.save();
    await createNotification({
      recipientId,
      actorId: requesterId,
      type: "friend_request",
      friendRequestId: existing._id,
    });
    return successResponse(res, 200, "Friend request sent", {
      requestId: existing.id,
      status: "outgoing",
    });
  }

  let request;
  try {
    request = await FriendRequest.create({
      requesterId,
      recipientId,
      pairKey,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "A friend request already exists");
    }
    throw error;
  }
  await createNotification({
    recipientId,
    actorId: requesterId,
    type: "friend_request",
    friendRequestId: request._id,
  });
  return successResponse(res, 201, "Friend request sent", {
    requestId: request.id,
    status: "outgoing",
  });
}

export async function respondFriendRequest(req, res) {
  const { action } = req.validatedBody;
  if (!mongoose.isValidObjectId(req.params.requestId)) {
    throw new ApiError(404, "Friend request not found");
  }
  const request = await FriendRequest.findOne({
    _id: req.params.requestId,
    recipientId: req.auth.sub,
    status: "pending",
  });
  if (!request) {
    throw new ApiError(404, "Friend request not found");
  }

  request.status = action === "accept" ? "accepted" : "declined";
  request.respondedAt = new Date();
  await request.save();
  await Notification.updateMany(
    {
      recipientId: req.auth.sub,
      friendRequestId: request._id,
      type: "friend_request",
      readAt: null,
    },
    { $set: { readAt: new Date() } }
  );
  if (action === "accept") {
    await createNotification({
      recipientId: request.requesterId,
      actorId: req.auth.sub,
      type: "friend_accepted",
      friendRequestId: request._id,
    });
  }
  return successResponse(
    res,
    200,
    action === "accept" ? "Friend request accepted" : "Friend request declined",
    { status: request.status }
  );
}

export async function cancelFriendRequest(req, res) {
  if (!mongoose.isValidObjectId(req.params.requestId)) {
    throw new ApiError(404, "Friend request not found");
  }
  const request = await FriendRequest.findOneAndDelete({
    _id: req.params.requestId,
    requesterId: req.auth.sub,
    status: "pending",
  });
  if (!request) {
    throw new ApiError(404, "Friend request not found");
  }
  await Notification.deleteMany({
    recipientId: request.recipientId,
    friendRequestId: request._id,
    type: "friend_request",
  });
  return successResponse(res, 200, "Friend request cancelled");
}

export async function removeFriend(req, res) {
  if (!mongoose.isValidObjectId(req.params.userId)) {
    throw new ApiError(404, "Friend not found");
  }
  const removed = await FriendRequest.findOneAndDelete({
    status: "accepted",
    $or: [
      { requesterId: req.auth.sub, recipientId: req.params.userId },
      { requesterId: req.params.userId, recipientId: req.auth.sub },
    ],
  });
  if (!removed) {
    throw new ApiError(404, "Friend not found");
  }
  return successResponse(res, 200, "Friend removed");
}

export async function getFriendRequests(req, res) {
  const direction = req.query.direction === "sent" ? "sent" : "received";
  const filter =
    direction === "sent"
      ? { requesterId: req.auth.sub, status: "pending" }
      : { recipientId: req.auth.sub, status: "pending" };
  const requests = await FriendRequest.find(filter)
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  const memberIds = requests.map((request) =>
    direction === "sent" ? request.recipientId : request.requesterId
  );
  const [users, profiles] = memberIds.length
    ? await Promise.all([
        User.find({ _id: { $in: memberIds }, status: "active" })
          .select("firstName lastName role")
          .lean(),
        Profile.find({ userId: { $in: memberIds } })
          .select("userId fullName professionalTitle profilePictureUrl")
          .lean(),
      ])
    : [[], []];
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  const profileMap = new Map(
    profiles.map((profile) => [profile.userId.toString(), profile])
  );
  const result = requests
    .filter((request) => {
      const id = (direction === "sent"
        ? request.recipientId
        : request.requesterId
      ).toString();
      return (
        userMap.has(id) &&
        profileMap.get(id)?.visibility !== "private"
      );
    })
    .map((request) => {
      const memberId = (direction === "sent"
        ? request.recipientId
        : request.requesterId
      ).toString();
      return {
        id: request._id.toString(),
        createdAt: request.createdAt,
        member: memberSummary(userMap.get(memberId), profileMap.get(memberId)),
      };
    });

  return successResponse(res, 200, "Friend requests loaded", {
    requests: result,
    direction,
  });
}

export async function getFriends(req, res) {
  const memberId = req.query.userId || req.auth.sub;
  if (!mongoose.isValidObjectId(memberId)) {
    throw new ApiError(404, "User not found");
  }
  if (memberId !== req.auth.sub) {
    await findPublicUser(memberId);
  }
  const viewerId = new mongoose.Types.ObjectId(memberId);
  const requests = await FriendRequest.find({
    status: "accepted",
    $or: [{ requesterId: viewerId }, { recipientId: viewerId }],
  })
    .sort({ respondedAt: -1 })
    .limit(100)
    .lean();
  const friendIds = requests.map((request) =>
    request.requesterId.equals(viewerId)
      ? request.recipientId
      : request.requesterId
  );
  const [users, profiles] = friendIds.length
    ? await Promise.all([
        User.find({ _id: { $in: friendIds }, status: "active" })
          .select("firstName lastName role")
          .lean(),
        Profile.find({ userId: { $in: friendIds } })
          .select("userId fullName professionalTitle profilePictureUrl")
          .lean(),
      ])
    : [[], []];
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  const profileMap = new Map(
    profiles.map((profile) => [profile.userId.toString(), profile])
  );
  const friends = friendIds
    .map((id) => {
      const key = id.toString();
      const user = userMap.get(key);
      return user && profileMap.get(key)?.visibility !== "private"
        ? memberSummary(user, profileMap.get(key))
        : null;
    })
    .filter(Boolean);

  return successResponse(res, 200, "Friends loaded", { friends });
}
