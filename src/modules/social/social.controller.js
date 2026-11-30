import mongoose from "mongoose";
import { Comment } from "./comment.model.js";
import { CommentReaction } from "./comment-reaction.model.js";
import { Follow } from "./follow.model.js";
import { Like } from "./like.model.js";
import { createNotification } from "./notification.service.js";
import { Post } from "./post.model.js";
import { Profile } from "../profiles/profile.model.js";
import { Report } from "./report.model.js";
import { User } from "../auth/user.model.js";
import { uploadPostImage } from "./social.media.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";

function objectIdOrNotFound(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    throw new ApiError(404, `${label} not found`);
  }
  return new mongoose.Types.ObjectId(value);
}

async function findVisiblePost(postId, viewerId) {
  const postObjectId = objectIdOrNotFound(postId, "Post");
  const post = await Post.findOne({ _id: postObjectId, status: "active" }).lean();
  if (!post) {
    throw new ApiError(404, "Post not found");
  }

  const author = await User.findOne({
    _id: post.authorId,
    status: "active",
  }).select("_id");
  if (!author) {
    throw new ApiError(404, "Post not found");
  }

  if (post.authorId.toString() !== viewerId) {
    const profile = await Profile.findOne({ userId: post.authorId }).select(
      "visibility"
    );
    if (profile?.visibility === "private") {
      throw new ApiError(404, "Post not found");
    }
  }

  return post;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function getFeed(req, res) {
  const { feed, page, limit, authorId, postId, q } = req.validatedQuery;
  const viewerId = new mongoose.Types.ObjectId(req.auth.sub);
  const match = { status: "active" };

  if (authorId) {
    match.authorId = objectIdOrNotFound(authorId, "User");
  }
  if (postId) {
    match._id = objectIdOrNotFound(postId, "Post");
  }
  if (q) {
    match.text = { $regex: escapeRegExp(q), $options: "i" };
  }

  if (feed === "following" && !authorId && !postId) {
    const followedUsers = await Follow.find({ followerId: viewerId })
      .select("followingId")
      .lean();
    match.authorId = {
      $in: [viewerId, ...followedUsers.map((follow) => follow.followingId)],
    };
  }

  const [result] = await Post.aggregate([
    { $match: match },
    {
      $lookup: {
        from: User.collection.name,
        localField: "authorId",
        foreignField: "_id",
        as: "authorUser",
      },
    },
    { $unwind: "$authorUser" },
    { $match: { "authorUser.status": "active" } },
    {
      $lookup: {
        from: Profile.collection.name,
        localField: "authorId",
        foreignField: "userId",
        as: "authorProfile",
      },
    },
    {
      $unwind: {
        path: "$authorProfile",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $match: {
        $or: [
          { authorId: viewerId },
          { "authorProfile.visibility": { $ne: "private" } },
        ],
      },
    },
    {
      $facet: {
        posts: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              _id: 1,
              authorId: 1,
              text: 1,
              imageUrl: 1,
              portfolioUrl: 1,
              createdAt: 1,
              updatedAt: 1,
              author: {
                id: "$authorUser._id",
                name: {
                  $cond: [
                    {
                      $gt: [
                        {
                          $strLenCP: {
                            $ifNull: ["$authorProfile.fullName", ""],
                          },
                        },
                        0,
                      ],
                    },
                    "$authorProfile.fullName",
                    {
                      $trim: {
                        input: {
                          $concat: [
                            "$authorUser.firstName",
                            " ",
                            "$authorUser.lastName",
                          ],
                        },
                      },
                    },
                  ],
                },
                role: "$authorUser.role",
                avatarUrl: "$authorProfile.profilePictureUrl",
                title: "$authorProfile.professionalTitle",
              },
            },
          },
        ],
        metadata: [{ $count: "total" }],
      },
    },
  ]);

  const posts = result?.posts || [];
  const total = result?.metadata?.[0]?.total || 0;
  const postIds = posts.map((post) => post._id);
  const authorIds = [...new Set(posts.map((post) => post.authorId.toString()))]
    .map((id) => new mongoose.Types.ObjectId(id));

  const [likeCounts, commentCounts, likedPosts, reportedPosts, following] =
    postIds.length
      ? await Promise.all([
          Like.aggregate([
            { $match: { postId: { $in: postIds } } },
            { $group: { _id: "$postId", count: { $sum: 1 } } },
          ]),
          Comment.aggregate([
            { $match: { postId: { $in: postIds } } },
            { $group: { _id: "$postId", count: { $sum: 1 } } },
          ]),
          Like.find({ postId: { $in: postIds }, userId: viewerId })
            .select("postId")
            .lean(),
          Report.find({ postId: { $in: postIds }, reporterId: viewerId })
            .select("postId")
            .lean(),
          Follow.find({
            followerId: viewerId,
            followingId: { $in: authorIds },
          })
            .select("followingId")
            .lean(),
        ])
      : [[], [], [], [], []];

  const countMap = (items) =>
    new Map(items.map((item) => [item._id.toString(), item.count]));
  const likeCountMap = countMap(likeCounts);
  const commentCountMap = countMap(commentCounts);
  const likedIds = new Set(likedPosts.map((item) => item.postId.toString()));
  const reportedIds = new Set(
    reportedPosts.map((item) => item.postId.toString())
  );
  const followingIds = new Set(
    following.map((item) => item.followingId.toString())
  );
  const resultPosts = posts.map((post) => ({
    id: post._id.toString(),
    author: {
      ...post.author,
      id: post.authorId.toString(),
    },
    text: post.text,
    imageUrl: post.imageUrl,
    portfolioUrl: post.portfolioUrl,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    likeCount: likeCountMap.get(post._id.toString()) || 0,
    commentCount: commentCountMap.get(post._id.toString()) || 0,
    likedByMe: likedIds.has(post._id.toString()),
    reportedByMe: reportedIds.has(post._id.toString()),
    isFollowingAuthor: followingIds.has(post.authorId.toString()),
    isMine: post.authorId.toString() === req.auth.sub,
  }));

  return successResponse(res, 200, "Social feed loaded", {
    posts: resultPosts,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  });
}

export async function createPost(req, res) {
  const { text, portfolioUrl } = req.validatedBody;
  if (!text && !req.file) {
    throw new ApiError(400, "Add text or attach an image to publish a post");
  }

  let uploadedImage;
  if (req.file) {
    uploadedImage = await uploadPostImage(req.file);
    if (!uploadedImage?.secure_url || !uploadedImage?.public_id) {
      throw new Error("Image upload did not return a valid result");
    }
  }

  const post = await Post.create({
    authorId: req.auth.sub,
    text,
    portfolioUrl: portfolioUrl || "",
    imageUrl: uploadedImage?.secure_url || "",
    imagePublicId: uploadedImage?.public_id || "",
  });

  return successResponse(res, 201, "Post published", {
    post: {
      id: post.id,
      text: post.text,
      imageUrl: post.imageUrl,
      portfolioUrl: post.portfolioUrl,
      createdAt: post.createdAt,
    },
  });
}

export async function updatePost(req, res) {
  const postObjectId = objectIdOrNotFound(req.params.postId, "Post");
  const post = await Post.findOne({
    _id: postObjectId,
    status: "active",
    authorId: req.auth.sub,
  });
  if (!post) {
    throw new ApiError(404, "Post not found");
  }

  const { text, portfolioUrl } = req.validatedBody;
  const nextText = text === undefined ? post.text : text;
  if (!nextText && !post.imageUrl) {
    throw new ApiError(400, "A post must contain text or an image");
  }
  if (text !== undefined) {
    post.text = text;
  }
  if (portfolioUrl !== undefined) {
    post.portfolioUrl = portfolioUrl;
  }
  await post.save();

  return successResponse(res, 200, "Post updated", {
    post: {
      id: post.id,
      text: post.text,
      imageUrl: post.imageUrl,
      portfolioUrl: post.portfolioUrl,
      updatedAt: post.updatedAt,
    },
  });
}

export async function deletePost(req, res) {
  const postObjectId = objectIdOrNotFound(req.params.postId, "Post");
  const post = await Post.findOneAndUpdate(
    { _id: postObjectId, authorId: req.auth.sub, status: "active" },
    { $set: { status: "deleted" } },
    { new: true }
  );
  if (!post) {
    throw new ApiError(404, "Post not found");
  }

  return successResponse(res, 200, "Post deleted");
}

export async function likePost(req, res) {
  const post = await findVisiblePost(req.params.postId, req.auth.sub);
  const userId = new mongoose.Types.ObjectId(req.auth.sub);
  let created = false;
  try {
    const result = await Like.updateOne(
      { postId: post._id, userId },
      { $setOnInsert: { postId: post._id, userId } },
      { upsert: true }
    );
    created = result.upsertedCount === 1;
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
  }
  if (created) {
    await createNotification({
      recipientId: post.authorId,
      actorId: userId,
      type: "post_like",
      postId: post._id,
    });
  }

  return successResponse(res, 200, "Post liked");
}

export async function unlikePost(req, res) {
  const post = await findVisiblePost(req.params.postId, req.auth.sub);
  await Like.deleteOne({
    postId: post._id,
    userId: req.auth.sub,
  });
  return successResponse(res, 200, "Post unliked");
}

function serializeComment(
  comment,
  user,
  profile,
  reactionCount = 0,
  reactedByMe = false
) {
  return {
    id: comment._id.toString(),
    parentCommentId: comment.parentCommentId?.toString() || null,
    text: comment.text,
    createdAt: comment.createdAt,
    reactionCount,
    reactedByMe,
    author: {
      id: user._id.toString(),
      name:
        profile?.fullName ||
        `${user.firstName} ${user.lastName}`.trim(),
      avatarUrl: profile?.profilePictureUrl || "",
      role: user.role,
    },
  };
}

export async function getComments(req, res) {
  const post = await findVisiblePost(req.params.postId, req.auth.sub);
  const comments = await Comment.find({ postId: post._id })
    .sort({ createdAt: 1 })
    .limit(100)
    .lean();
  const commentIds = comments.map((comment) => comment._id);
  const authorIds = [...new Set(comments.map((comment) => comment.authorId.toString()))]
    .map((id) => new mongoose.Types.ObjectId(id));
  const [users, profiles, reactionCounts, myReactions] = commentIds.length
    ? await Promise.all([
        User.find({ _id: { $in: authorIds }, status: "active" })
          .select("firstName lastName role")
          .lean(),
        Profile.find({ userId: { $in: authorIds } })
          .select("userId fullName profilePictureUrl")
          .lean(),
        CommentReaction.aggregate([
          { $match: { commentId: { $in: commentIds } } },
          { $group: { _id: "$commentId", count: { $sum: 1 } } },
        ]),
        CommentReaction.find({
          commentId: { $in: commentIds },
          userId: req.auth.sub,
        })
          .select("commentId")
          .lean(),
      ])
    : [[], [], [], []];
  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  const profileMap = new Map(
    profiles.map((profile) => [profile.userId.toString(), profile])
  );
  const reactionCountMap = new Map(
    reactionCounts.map((reaction) => [
      reaction._id.toString(),
      reaction.count,
    ])
  );
  const reactedCommentIds = new Set(
    myReactions.map((reaction) => reaction.commentId.toString())
  );
  const visibleComments = comments
    .filter((comment) => userMap.has(comment.authorId.toString()))
    .map((comment) =>
      serializeComment(
        comment,
        userMap.get(comment.authorId.toString()),
        profileMap.get(comment.authorId.toString()),
        reactionCountMap.get(comment._id.toString()) || 0,
        reactedCommentIds.has(comment._id.toString())
      )
    );

  return successResponse(res, 200, "Comments loaded", {
    comments: visibleComments,
  });
}

export async function addComment(req, res) {
  const post = await findVisiblePost(req.params.postId, req.auth.sub);
  let parentCommentId = null;
  let parentComment = null;
  if (req.validatedBody.parentCommentId) {
    const parentId = objectIdOrNotFound(
      req.validatedBody.parentCommentId,
      "Comment"
    );
    parentComment = await Comment.findOne({
      _id: parentId,
      postId: post._id,
      parentCommentId: null,
    }).select("_id authorId");
    if (!parentComment) {
      throw new ApiError(404, "Reply target not found");
    }
    parentCommentId = parentComment._id;
  }

  const comment = await Comment.create({
    postId: post._id,
    authorId: req.auth.sub,
    parentCommentId,
    text: req.validatedBody.text,
  });
  const recipients = new Map();
  recipients.set(post.authorId.toString(), {
    recipientId: post.authorId,
    type: "post_comment",
  });
  if (parentComment) {
    recipients.set(parentComment.authorId.toString(), {
      recipientId: parentComment.authorId,
      type: "comment_reply",
    });
  }
  await Promise.all(
    [...recipients.values()].map(({ recipientId, type }) =>
      createNotification({
        recipientId,
        actorId: req.auth.sub,
        type,
        postId: post._id,
        commentId: comment._id,
      })
    )
  );
  const [user, profile] = await Promise.all([
    User.findById(req.auth.sub).select("firstName lastName role").lean(),
    Profile.findOne({ userId: req.auth.sub })
      .select("fullName profilePictureUrl")
      .lean(),
  ]);

  return successResponse(res, 201, "Comment added", {
    comment: serializeComment(comment, user, profile),
  });
}

export async function deleteComment(req, res) {
  const commentObjectId = objectIdOrNotFound(req.params.commentId, "Comment");
  const comment = await Comment.findById(commentObjectId);
  if (!comment) {
    throw new ApiError(404, "Comment not found");
  }
  const post = await Post.findOne({
    _id: comment.postId,
    status: "active",
  }).select("authorId");
  if (
    !post ||
    (comment.authorId.toString() !== req.auth.sub &&
      post.authorId.toString() !== req.auth.sub)
  ) {
    throw new ApiError(404, "Comment not found");
  }

  const commentIds = [comment._id];
  if (!comment.parentCommentId) {
    const replies = await Comment.find({ parentCommentId: comment._id })
      .select("_id")
      .lean();
    commentIds.push(...replies.map((reply) => reply._id));
  }
  await Promise.all([
    Comment.deleteMany({ _id: { $in: commentIds } }),
    CommentReaction.deleteMany({ commentId: { $in: commentIds } }),
  ]);
  return successResponse(res, 200, "Comment deleted");
}

async function findVisibleComment(commentId, viewerId) {
  const commentObjectId = objectIdOrNotFound(commentId, "Comment");
  const comment = await Comment.findById(commentObjectId);
  if (!comment) {
    throw new ApiError(404, "Comment not found");
  }
  await findVisiblePost(comment.postId, viewerId);
  return comment;
}

export async function reactToComment(req, res) {
  const comment = await findVisibleComment(req.params.commentId, req.auth.sub);
  const userId = new mongoose.Types.ObjectId(req.auth.sub);
  let created = false;
  try {
    const result = await CommentReaction.updateOne(
      { commentId: comment._id, userId },
      { $setOnInsert: { commentId: comment._id, userId } },
      { upsert: true }
    );
    created = result.upsertedCount === 1;
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
  }
  if (created) {
    await createNotification({
      recipientId: comment.authorId,
      actorId: userId,
      type: "comment_reaction",
      postId: comment.postId,
      commentId: comment._id,
    });
  }
  return successResponse(res, 200, "Comment reaction saved");
}

export async function unreactToComment(req, res) {
  const comment = await findVisibleComment(req.params.commentId, req.auth.sub);
  await CommentReaction.deleteOne({
    commentId: comment._id,
    userId: req.auth.sub,
  });
  return successResponse(res, 200, "Comment reaction removed");
}

export async function reportPost(req, res) {
  const post = await findVisiblePost(req.params.postId, req.auth.sub);
  if (post.authorId.toString() === req.auth.sub) {
    throw new ApiError(400, "You cannot report your own post");
  }

  try {
    await Report.create({
      postId: post._id,
      reporterId: req.auth.sub,
      reason: req.validatedBody.reason,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "You have already reported this post");
    }
    throw error;
  }

  return successResponse(res, 201, "Report submitted");
}

export async function followUser(req, res) {
  const followingId = objectIdOrNotFound(req.params.userId, "User");
  const followerId = new mongoose.Types.ObjectId(req.auth.sub);
  if (followingId.equals(followerId)) {
    throw new ApiError(400, "You cannot follow yourself");
  }

  const target = await User.findOne({
    _id: followingId,
    status: "active",
  }).select("_id");
  const profile = target
    ? await Profile.findOne({ userId: followingId }).select("visibility")
    : null;
  if (!target || profile?.visibility === "private") {
    throw new ApiError(404, "User not found");
  }

  let created = false;
  try {
    const result = await Follow.updateOne(
      { followerId, followingId },
      { $setOnInsert: { followerId, followingId } },
      { upsert: true }
    );
    created = result.upsertedCount === 1;
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
  }
  if (created) {
    await createNotification({
      recipientId: followingId,
      actorId: followerId,
      type: "follow",
    });
  }

  return successResponse(res, 200, "User followed");
}

export async function unfollowUser(req, res) {
  const followingId = objectIdOrNotFound(req.params.userId, "User");
  await Follow.deleteOne({
    followerId: req.auth.sub,
    followingId,
  });
  return successResponse(res, 200, "User unfollowed");
}

export async function getSuggestions(req, res) {
  const viewerId = new mongoose.Types.ObjectId(req.auth.sub);
  const existingFollows = await Follow.find({ followerId: viewerId })
    .select("followingId")
    .lean();
  const excludedIds = [
    viewerId,
    ...existingFollows.map((follow) => follow.followingId),
  ];

  const [users, trendingSkills] = await Promise.all([
    Profile.aggregate([
      { $match: { visibility: "public", userId: { $nin: excludedIds } } },
      {
        $lookup: {
          from: User.collection.name,
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      { $match: { "user.status": "active" } },
      {
        $project: {
          _id: 0,
          id: "$user._id",
          name: {
            $cond: [
              {
                $gt: [
                  { $strLenCP: { $ifNull: ["$fullName", ""] } },
                  0,
                ],
              },
              "$fullName",
              {
                $trim: {
                  input: {
                    $concat: ["$user.firstName", " ", "$user.lastName"],
                  },
                },
              },
            ],
          },
          role: "$user.role",
          avatarUrl: "$profilePictureUrl",
          title: "$professionalTitle",
        },
      },
      { $limit: 5 },
    ]),
    Profile.aggregate([
      { $match: { visibility: "public", "skills.0": { $exists: true } } },
      { $unwind: "$skills" },
      { $group: { _id: { $toLower: "$skills" }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 5 },
      { $project: { _id: 0, name: "$_id", count: 1 } },
    ]),
  ]);

  return successResponse(res, 200, "Social suggestions loaded", {
    users,
    trendingSkills,
  });
}
