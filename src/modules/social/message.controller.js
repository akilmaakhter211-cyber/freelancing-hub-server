import mongoose from "mongoose";
import { Conversation } from "./conversation.model.js";
import { DirectMessage } from "./direct-message.model.js";
import { Notification } from "./notification.model.js";
import { createNotification } from "./notification.service.js";
import { Profile } from "../profiles/profile.model.js";
import { User } from "../auth/user.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

function orderedParticipants(firstId, secondId) {
  return [firstId.toString(), secondId.toString()].sort();
}

async function findPublicRecipient(userId, viewerId) {
  if (!mongoose.isValidObjectId(userId) || userId === viewerId) {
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
  return {
    user,
    profile,
    member: {
      id: user._id.toString(),
      name:
        profile?.fullName ||
        `${user.firstName} ${user.lastName}`.trim(),
      avatarUrl: profile?.profilePictureUrl || "",
      role: user.role,
    },
  };
}

async function findConversation(conversationId, userId) {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new ApiError(404, "Conversation not found");
  }
  const conversation = await Conversation.findOne({
    _id: conversationId,
    participantIds: userId,
  });
  if (!conversation) {
    throw new ApiError(404, "Conversation not found");
  }
  return conversation;
}

export async function listConversations(req, res) {
  const viewerId = new mongoose.Types.ObjectId(req.auth.sub);
  const conversations = await Conversation.find({
    participantIds: viewerId,
  })
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean();
  const otherIds = conversations
    .map((conversation) =>
      conversation.participantIds.find((id) => !id.equals(viewerId))
    )
    .filter(Boolean);
  const [users, profiles, lastMessages] = otherIds.length
    ? await Promise.all([
        User.find({ _id: { $in: otherIds }, status: "active" })
          .select("firstName lastName role")
          .lean(),
        Profile.find({ userId: { $in: otherIds } })
          .select("userId fullName profilePictureUrl")
          .lean(),
        Promise.all(
          conversations.map((conversation) =>
            DirectMessage.findOne({ conversationId: conversation._id })
              .sort({ createdAt: -1 })
              .lean()
          )
        ),
      ])
    : [[], [], []];
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  const profileMap = new Map(
    profiles.map((profile) => [profile.userId.toString(), profile])
  );
  const items = conversations
    .map((conversation, index) => {
      const otherId = conversation.participantIds.find(
        (id) => !id.equals(viewerId)
      )?.toString();
      const user = userMap.get(otherId);
      const profile = profileMap.get(otherId);
      if (!user || profile?.visibility === "private") return null;
      return {
        id: conversation._id.toString(),
        member: {
          id: otherId,
          name:
            profile?.fullName ||
            `${user.firstName} ${user.lastName}`.trim(),
          avatarUrl: profile?.profilePictureUrl || "",
          role: user.role,
        },
        lastMessage: lastMessages[index]
          ? {
              text: lastMessages[index].deletedAt
                ? "This message was deleted"
                : lastMessages[index].text,
              senderId: lastMessages[index].senderId.toString(),
              createdAt: lastMessages[index].createdAt,
              editedAt: lastMessages[index].editedAt || null,
              deleted: Boolean(lastMessages[index].deletedAt),
            }
          : null,
        updatedAt: conversation.lastMessageAt,
      };
    })
    .filter(Boolean);
  return successResponse(res, 200, "Conversations loaded", {
    conversations: items,
  });
}

export async function startConversation(req, res) {
  const viewerId = new mongoose.Types.ObjectId(req.auth.sub);
  const recipient = await findPublicRecipient(req.params.userId, req.auth.sub);
  const recipientId = recipient.user._id;
  const participants = orderedParticipants(viewerId, recipientId);
  const participantKey = participants.join(":");
  let conversation = await Conversation.findOne({ participantKey });
  if (!conversation) {
    try {
      conversation = await Conversation.create({
        participantIds: participants,
        participantKey,
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      conversation = await Conversation.findOne({ participantKey });
    }
  }
  return successResponse(res, 200, "Conversation ready", {
    conversation: {
      id: conversation.id,
      member: recipient.member,
    },
  });
}

export async function getConversationMessages(req, res) {
  const conversation = await findConversation(
    req.params.conversationId,
    req.auth.sub
  );
  await DirectMessage.updateMany(
    {
      conversationId: conversation._id,
      senderId: { $ne: req.auth.sub },
      readAt: null,
    },
    { $set: { readAt: new Date() } }
  );
  await Notification.updateMany(
    {
      recipientId: req.auth.sub,
      conversationId: conversation._id,
      type: "message",
      readAt: null,
    },
    { $set: { readAt: new Date() } }
  );
  const messages = await DirectMessage.find({
    conversationId: conversation._id,
  })
    .sort({ createdAt: 1 })
    .limit(300)
    .lean();
  const replyToIds = [
    ...new Set(
      messages
        .map((message) => message.replyToMessageId?.toString())
        .filter(Boolean)
    ),
  ].map((id) => new mongoose.Types.ObjectId(id));
  const replyMessages = replyToIds.length
    ? await DirectMessage.find({
        _id: { $in: replyToIds },
        conversationId: conversation._id,
      })
        .select("_id senderId text deletedAt")
        .lean()
    : [];
  const replyMap = new Map(
    replyMessages.map((message) => [message._id.toString(), message])
  );
  return successResponse(res, 200, "Messages loaded", {
    messages: messages.map((message) => {
      const replyToMessage = message.replyToMessageId
        ? replyMap.get(message.replyToMessageId.toString())
        : null;
      return {
        id: message._id.toString(),
        senderId: message.senderId.toString(),
        text: message.deletedAt ? "" : message.text,
        createdAt: message.createdAt,
        editedAt: message.editedAt || null,
        deleted: Boolean(message.deletedAt),
        readAt: message.readAt,
        replyTo: message.replyToMessageId
          ? {
              id: message.replyToMessageId.toString(),
              senderId: replyToMessage?.senderId.toString() || "",
              text: replyToMessage?.deletedAt
                ? ""
                : replyToMessage?.text || "",
              deleted: Boolean(
                !replyToMessage || replyToMessage.deletedAt
              ),
            }
          : null,
      };
    }),
  });
}

export async function sendConversationMessage(req, res) {
  const conversation = await findConversation(
    req.params.conversationId,
    req.auth.sub
  );
  let replyToMessage = null;
  let replyToMessageId = null;
  if (req.validatedBody.replyToMessageId) {
    replyToMessageId = new mongoose.Types.ObjectId(
      req.validatedBody.replyToMessageId
    );
    replyToMessage = await DirectMessage.findOne({
      _id: replyToMessageId,
      conversationId: conversation._id,
      deletedAt: null,
    })
      .select("_id senderId text")
      .lean();
    if (!replyToMessage) {
      throw new ApiError(404, "Reply target not found");
    }
  }
  const message = await DirectMessage.create({
    conversationId: conversation._id,
    senderId: req.auth.sub,
    text: req.validatedBody.text,
    replyToMessageId,
  });
  conversation.lastMessageAt = message.createdAt;
  await conversation.save();
  const recipientId = conversation.participantIds.find(
    (participantId) => participantId.toString() !== req.auth.sub
  );
  await createNotification({
    recipientId,
    actorId: req.auth.sub,
    type: "message",
    conversationId: conversation._id,
  });
  return successResponse(res, 201, "Message sent", {
    message: {
      id: message.id,
      senderId: message.senderId.toString(),
      text: message.text,
      createdAt: message.createdAt,
      replyTo: replyToMessage
        ? {
            id: replyToMessage._id.toString(),
            senderId: replyToMessage.senderId.toString(),
            text: replyToMessage.text,
            deleted: false,
          }
        : null,
    },
  });
}

export async function editConversationMessage(req, res) {
  const conversation = await findConversation(
    req.params.conversationId,
    req.auth.sub
  );
  if (!mongoose.isValidObjectId(req.params.messageId)) {
    throw new ApiError(404, "Message not found");
  }
  const messageId = new mongoose.Types.ObjectId(req.params.messageId);
  const message = await DirectMessage.findOne({
    _id: messageId,
    conversationId: conversation._id,
    senderId: req.auth.sub,
    deletedAt: null,
  });
  if (!message) {
    throw new ApiError(404, "Message not found");
  }
  message.text = req.validatedBody.text;
  message.editedAt = new Date();
  await message.save();
  return successResponse(res, 200, "Message updated", {
    message: {
      id: message.id,
      senderId: message.senderId.toString(),
      text: message.text,
      createdAt: message.createdAt,
      editedAt: message.editedAt,
      deleted: false,
    },
  });
}

export async function deleteConversationMessage(req, res) {
  const conversation = await findConversation(
    req.params.conversationId,
    req.auth.sub
  );
  if (!mongoose.isValidObjectId(req.params.messageId)) {
    throw new ApiError(404, "Message not found");
  }
  const message = await DirectMessage.findOne({
    _id: req.params.messageId,
    conversationId: conversation._id,
    senderId: req.auth.sub,
    deletedAt: null,
  });
  if (!message) {
    throw new ApiError(404, "Message not found");
  }
  message.deletedAt = new Date();
  await message.save();
  return successResponse(res, 200, "Message deleted", {
    message: {
      id: message.id,
      deleted: true,
      deletedAt: message.deletedAt,
    },
  });
}
