import { Notification } from "./notification.model.js";
import { User } from "../auth/user.model.js";

function preferenceForType(type) {
  if (type === "friend_request" || type === "friend_accepted") {
    return "friendRequests";
  }
  if (type === "message") {
    return "messages";
  }
  return "socialActivity";
}

export async function createNotification({
  recipientId,
  actorId,
  type,
  friendRequestId,
  postId,
  commentId,
  conversationId,
}) {
  if (
    !recipientId ||
    !actorId ||
    recipientId.toString() === actorId.toString()
  ) {
    return null;
  }

  const recipient = await User.findOne({
    _id: recipientId,
    status: "active",
  })
    .select("notificationPreferences")
    .lean();
  if (
    !recipient ||
    recipient.notificationPreferences?.[preferenceForType(type)] === false
  ) {
    return null;
  }

  return Notification.create({
    recipientId,
    actorId,
    type,
    friendRequestId: friendRequestId || null,
    postId: postId || null,
    commentId: commentId || null,
    conversationId: conversationId || null,
  });
}
