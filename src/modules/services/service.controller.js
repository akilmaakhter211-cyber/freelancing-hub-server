import mongoose from "mongoose";
import { User } from "../auth/user.model.js";
import { Profile } from "../profiles/profile.model.js";
import { Review } from "../reviews/review.model.js";
import { ApiError } from "../../utils/api-error.js";
import { successResponse } from "../../utils/api-response.js";
import { Service } from "./service.model.js";
import { accountRoleQuery } from "../auth/account-roles.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function publicService(service, rating = service) {
  const freelancer = service.freelancerId || service.freelancer;
  const average = rating?.ratingAverage ?? rating?.average ?? 0;

  return {
    id: service._id.toString(),
    title: service.title,
    description: service.description,
    category: service.category,
    skills: service.skills,
    pricingType: service.pricingType,
    priceMinor: service.priceMinor,
    currency: service.currency,
    deliveryDays: service.deliveryDays,
    createdAt: service.createdAt,
    freelancer: {
      id: freelancer._id.toString(),
      fullName:
        freelancer.fullName ||
        `${freelancer.firstName} ${freelancer.lastName}`.trim(),
    },
    ratingAverage: Math.round(average * 10) / 10,
    reviewCount: rating?.reviewCount ?? rating?.count ?? 0,
  };
}

async function getReviewStats(serviceIds) {
  if (serviceIds.length === 0) {
    return new Map();
  }

  const stats = await Review.aggregate([
    { $match: { serviceId: { $in: serviceIds } } },
    {
      $group: {
        _id: "$serviceId",
        average: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);

  return new Map(stats.map((item) => [item._id.toString(), item]));
}

export function buildServiceSearchPipeline(filters) {
  const query = { status: "active" };

  if (filters.category) {
    query.category = new RegExp(
      `^${escapeRegex(filters.category)}$`,
      "i"
    );
  }
  if (filters.skill) {
    query.skills = new RegExp(escapeRegex(filters.skill), "i");
  }
  if (filters.pricingType) {
    query.pricingType = filters.pricingType;
  }
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    query.currency = filters.currency;
    query.priceMinor = {};
    if (filters.minPrice !== undefined) {
      query.priceMinor.$gte = Math.round(filters.minPrice * 100);
    }
    if (filters.maxPrice !== undefined) {
      query.priceMinor.$lte = Math.round(filters.maxPrice * 100);
    }
  }
  if (filters.q) {
    const search = new RegExp(escapeRegex(filters.q), "i");
    query.$or = [
      { title: search },
      { description: search },
      { category: search },
      { skills: search },
    ];
  }

  const sort = {
    recent: { createdAt: -1, _id: 1 },
    price_asc: { priceMinor: 1, _id: 1 },
    price_desc: { priceMinor: -1, _id: 1 },
  }[filters.sort];
  return [
      { $match: query },
      {
        $lookup: {
          from: User.collection.name,
          localField: "freelancerId",
          foreignField: "_id",
          as: "freelancer",
        },
      },
      { $unwind: "$freelancer" },
      {
        $match: {
          ...accountRoleQuery("freelancer", "freelancer"),
          "freelancer.status": "active",
        },
      },
      {
        $lookup: {
          from: Profile.collection.name,
          localField: "freelancerId",
          foreignField: "userId",
          as: "profile",
        },
      },
      { $unwind: "$profile" },
      { $match: { "profile.visibility": "public" } },
      {
        $addFields: {
          freelancerName: {
            $cond: [
              { $ne: [{ $ifNull: ["$profile.fullName", ""] }, ""] },
              "$profile.fullName",
              {
                $trim: {
                  input: {
                    $concat: [
                      "$freelancer.firstName",
                      " ",
                      "$freelancer.lastName",
                    ],
                  },
                },
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: Review.collection.name,
          localField: "_id",
          foreignField: "serviceId",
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
      { $sort: sort },
      {
        $facet: {
          services: [
            { $skip: (filters.page - 1) * filters.limit },
            { $limit: filters.limit },
            {
              $project: {
                _id: 1,
                title: 1,
                description: 1,
                category: 1,
                skills: 1,
                pricingType: 1,
                priceMinor: 1,
                currency: 1,
                deliveryDays: 1,
                createdAt: 1,
                ratingAverage: 1,
                reviewCount: 1,
                freelancer: {
                  _id: "$freelancer._id",
                  fullName: "$freelancerName",
                },
              },
            },
          ],
          metadata: [{ $count: "total" }],
        },
      },
  ];
}

function buildServiceCategoriesPipeline() {
  return [
      { $match: { status: "active" } },
      {
        $lookup: {
          from: User.collection.name,
          localField: "freelancerId",
          foreignField: "_id",
          as: "freelancer",
        },
      },
      { $unwind: "$freelancer" },
      {
        $match: {
          ...accountRoleQuery("freelancer", "freelancer"),
          "freelancer.status": "active",
        },
      },
      {
        $lookup: {
          from: Profile.collection.name,
          localField: "freelancerId",
          foreignField: "userId",
          as: "profile",
        },
      },
      { $unwind: "$profile" },
      { $match: { "profile.visibility": "public" } },
      { $group: { _id: "$category" } },
      { $sort: { _id: 1 } },
  ];
}

export async function getServices(req, res) {
  const filters = req.validatedQuery;
  const [results, categoryResults] = await Promise.all([
    Service.aggregate(buildServiceSearchPipeline(filters)),
    Service.aggregate(buildServiceCategoriesPipeline()),
  ]);
  const result = results[0] || { services: [], metadata: [] };
  const total = result.metadata[0]?.total || 0;

  return successResponse(res, 200, "Services loaded", {
    services: result.services.map((service) => publicService(service)),
    categories: categoryResults.map(({ _id }) => _id),
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    },
  });
}

export async function getMyServices(req, res) {
  const services = await Service.find({ freelancerId: req.auth.sub })
    .sort({ updatedAt: -1, _id: 1 })
    .lean();

  return successResponse(res, 200, "Your services loaded", {
    services: services.map((service) => ({
      ...service,
      id: service._id.toString(),
    })),
  });
}

export async function getServiceById(req, res) {
  if (!mongoose.isValidObjectId(req.params.serviceId)) {
    throw new ApiError(404, "Service not found");
  }

  const service = await Service.findOne({
    _id: req.params.serviceId,
    status: "active",
  })
    .populate({
      path: "freelancerId",
      match: {
        ...accountRoleQuery("freelancer"),
        status: "active",
      },
      select: "firstName lastName role status",
    })
    .lean();

  if (!service?.freelancerId) {
    throw new ApiError(404, "Service not found");
  }
  const profile = await Profile.findOne({
    userId: service.freelancerId._id,
    visibility: "public",
  })
    .select("fullName")
    .lean();
  if (!profile) {
    throw new ApiError(404, "Service not found");
  }

  const ratings = await getReviewStats([service._id]);
  return successResponse(
    res,
    200,
    "Service loaded",
    {
      ...publicService(service, ratings.get(service._id.toString())),
      freelancer: {
        id: service.freelancerId._id.toString(),
        fullName:
          profile.fullName ||
          `${service.freelancerId.firstName} ${service.freelancerId.lastName}`.trim(),
      },
    }
  );
}

export async function createService(req, res) {
  const freelancer = await User.findOne({
    _id: req.auth.sub,
    ...accountRoleQuery("freelancer"),
    status: "active",
  }).select("_id");

  if (!freelancer) {
    throw new ApiError(401, "Active freelancer account required");
  }

  const service = await Service.create({
    ...req.validatedBody,
    freelancerId: freelancer._id,
  });

  return successResponse(
    res,
    201,
    "Service published",
    { id: service.id, service },
  );
}

export async function updateService(req, res) {
  if (!mongoose.isValidObjectId(req.params.serviceId)) {
    throw new ApiError(404, "Service not found");
  }

  const freelancer = await User.findOne({
    _id: req.auth.sub,
    ...accountRoleQuery("freelancer"),
    status: "active",
  }).select("_id");

  if (!freelancer) {
    throw new ApiError(401, "Active freelancer account required");
  }

  const service = await Service.findOne({
    _id: req.params.serviceId,
    freelancerId: req.auth.sub,
  });

  if (!service) {
    throw new ApiError(404, "Service not found");
  }

  const updates = req.validatedBody;
  const nextPricingType = updates.pricingType || service.pricingType;
  const nextDeliveryDays =
    updates.deliveryDays !== undefined
      ? updates.deliveryDays
      : nextPricingType === "hourly"
        ? null
        : service.deliveryDays;

  if (nextPricingType === "fixed" && !nextDeliveryDays) {
    throw new ApiError(
      400,
      "Fixed-price services require an estimated delivery time"
    );
  }

  service.set({ ...updates, deliveryDays: nextDeliveryDays });
  await service.save();

  return successResponse(res, 200, "Service updated", { service });
}
