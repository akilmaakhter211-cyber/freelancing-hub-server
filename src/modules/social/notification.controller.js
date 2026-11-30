import mongoose from "mongoose";
import { Notification } from "./notification.model.js";
import { Profile } from "../profiles/profile.model.js";
import { User } from "../auth/user.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

const notificationTypesWithPosts = new Set([
  "post_like",
  "post_comment",
  "comment_reply",
  "comment_reaction",
]);

function notificationTarget(notification, actorId) {
  if (notification.type === "message") {
    return actorId
      ? `/messages?userId=${encodeURIComponent(actorId)}`
      : "/messages";
  }
  if (
    notificationTypesWithPosts.has(notification.type) &&
    notification.postId &&
    actorId
  ) {
    return `/community?post=${encodeURIComponent(notification.postId.toString())}`;
  }
  return actorId ? `/community?author=${encodeURIComponent(actorId)}` : "/notifications";
}

function serializeNotification(notification, user, profile) {
  const isActorVisible = Boolean(user) && profile?.visibility !== "private";
  const actorId = isActorVisible ? user._id.toString() : null;
  const actorName = isActorVisible
    ? profile?.fullName ||
      `${user.firstName} ${user.lastName}`.trim()
    : "FreelanceHub member";

  return {
    id: notification._id.toString(),
    type: notification.type,
    actor: {
      id: actorId,
      name: actorName,
      avatarUrl: isActorVisible ? profile?.profilePictureUrl || "" : "",
    },
    target: notificationTarget(notification, actorId),
    createdAt: notification.createdAt,
    readAt: notification.readAt,
    isRead: Boolean(notification.readAt),
  };
}

export async function getNotifications(req, res) {
  const { page, limit } = req.validatedQuery;
  const filter = { recipientId: req.auth.sub };
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, readAt: null }),
  ]);
  const actorIds = [
    ...new Set(notifications.map((item) => item.actorId.toString())),
  ].map((id) => new mongoose.Types.ObjectId(id));
  const [users, profiles] = actorIds.length
    ? await Promise.all([
        User.find({ _id: { $in: actorIds }, status: "active" })
          .select("firstName lastName")
          .lean(),
        Profile.find({ userId: { $in: actorIds } })
          .select("userId fullName profilePictureUrl visibility")
          .lean(),
      ])
    : [[], []];
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  const profileMap = new Map(
    profiles.map((profile) => [profile.userId.toString(), profile])
  );
  const pages = Math.ceil(total / limit);

  return successResponse(res, 200, "Notifications loaded", {
    notifications: notifications.map((notification) =>
      serializeNotification(
        notification,
        userMap.get(notification.actorId.toString()),
        profileMap.get(notification.actorId.toString())
      )
    ),
    unreadCount,
    pagination: { page, limit, total, pages },
  });
}

export async function markNotificationRead(req, res) {
  if (!mongoose.isValidObjectId(req.params.notificationId)) {
    throw new ApiError(404, "Notification not found");
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.notificationId, recipientId: req.auth.sub },
    { $set: { readAt: new Date() } },
    { new: true }
  ).select("_id readAt");
  if (!notification) {
    throw new ApiError(404, "Notification not found");
  }

  return successResponse(res, 200, "Notification marked as read", {
    id: notification.id,
    readAt: notification.readAt,
  });
}

export async function markAllNotificationsRead(req, res) {
  const result = await Notification.updateMany(
    { recipientId: req.auth.sub, readAt: null },
    { $set: { readAt: new Date() } }
  );

  return successResponse(res, 200, "Notifications marked as read", {
    updatedCount: result.modifiedCount,
  });
}
