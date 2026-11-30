import { User } from "../auth/user.model.js";
import { Profile } from "../profiles/profile.model.js";
import { Review } from "../reviews/review.model.js";
import { successResponse } from "../../utils/api-response.js";
import { accountRoleQuery } from "../auth/account-roles.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createProfileMatch(filters) {
  const match = { visibility: "public" };

  if (filters.category) {
    match.categories = new RegExp(
      `^${escapeRegex(filters.category)}$`,
      "i"
    );
  }

  if (filters.skill) {
    match.skills = new RegExp(escapeRegex(filters.skill), "i");
  }

  if (filters.availability) {
    match.availability = filters.availability;
  }

  if (filters.minRate !== undefined || filters.maxRate !== undefined) {
    const rate = { $gt: 0 };

    if (filters.minRate !== undefined) {
      rate.$gte = Math.round(filters.minRate * 100);
    }
    if (filters.maxRate !== undefined) {
      rate.$lte = Math.round(filters.maxRate * 100);
    }

    match.hourlyRateMinor = rate;
    match.currency = filters.currency;
  }

  return match;
}

export function buildFreelancerPipeline(filters) {
  const search = filters.q ? new RegExp(escapeRegex(filters.q), "i") : null;
  const sort = {
    recent: { updatedAt: -1, _id: 1 },
    rate_asc: { hourlyRateMinor: 1, _id: 1 },
    rate_desc: { hourlyRateMinor: -1, _id: 1 },
  }[filters.sort];

  return [
    { $match: createProfileMatch(filters) },
    {
      $lookup: {
        from: User.collection.name,
        localField: "userId",
        foreignField: "_id",
        as: "user",
      },
    },
    { $unwind: "$user" },
    {
      $match: {
        ...accountRoleQuery("freelancer", "user"),
        "user.status": "active",
      },
    },
    {
      $addFields: {
        displayName: {
          $cond: [
            { $ne: [{ $ifNull: ["$fullName", ""] }, ""] },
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
      },
    },
    ...(search
      ? [
          {
            $match: {
              $or: [
                { displayName: search },
                { professionalTitle: search },
                { bio: search },
                { skills: search },
                { categories: search },
                { location: search },
                { "user.firstName": search },
                { "user.lastName": search },
              ],
            },
          },
        ]
      : []),
    {
      $lookup: {
        from: Review.collection.name,
        localField: "user._id",
        foreignField: "freelancerId",
        as: "reviews",
      },
    },
    {
      $addFields: {
        ratingAverage: {
          $ifNull: [{ $avg: "$reviews.rating" }, 0],
        },
        reviewCount: { $size: "$reviews" },
      },
    },
    ...(filters.minRating
      ? [{ $match: { ratingAverage: { $gte: filters.minRating } } }]
      : []),
    {
      $facet: {
        freelancers: [
          { $sort: sort },
          { $skip: (filters.page - 1) * filters.limit },
          { $limit: filters.limit },
          {
            $project: {
              _id: 0,
              id: { $toString: "$user._id" },
              fullName: "$displayName",
              professionalTitle: 1,
              bio: 1,
              categories: { $ifNull: ["$categories", []] },
              skills: { $ifNull: ["$skills", []] },
              experienceYears: 1,
              hourlyRateMinor: 1,
              currency: 1,
              availability: 1,
              ratingAverage: 1,
              reviewCount: 1,
              location: 1,
              profilePictureUrl: 1,
              languages: { $ifNull: ["$languages", []] },
            },
          },
        ],
        metadata: [{ $count: "total" }],
      },
    },
  ];
}

function buildCategoriesPipeline() {
  return [
    { $match: { visibility: "public" } },
    {
      $lookup: {
        from: User.collection.name,
        localField: "userId",
        foreignField: "_id",
        as: "user",
      },
    },
    { $unwind: "$user" },
    {
      $match: {
        ...accountRoleQuery("freelancer", "user"),
        "user.status": "active",
      },
    },
    { $unwind: "$categories" },
    { $group: { _id: { $trim: { input: "$categories" } } } },
    { $match: { _id: { $ne: "" } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, name: "$_id" } },
  ];
}

export async function searchFreelancers(req, res) {
  const filters = req.validatedQuery;
  const [results, categoryResults] = await Promise.all([
    Profile.aggregate(buildFreelancerPipeline(filters)),
    Profile.aggregate(buildCategoriesPipeline()),
  ]);
  const result = results[0] || { freelancers: [], metadata: [] };
  const total = result.metadata[0]?.total || 0;
  const totalPages = Math.ceil(total / filters.limit);

  return successResponse(res, 200, "Freelancers loaded", {
    freelancers: result.freelancers,
    categories: categoryResults.map(({ name }) => name),
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages,
    },
  });
}
