import { z } from "zod";

const serviceFields = {
  title: z.string().trim().min(5).max(100),
  description: z.string().trim().min(30).max(2000),
  category: z.string().trim().min(1).max(80),
  skills: z.array(z.string().trim().min(1).max(50)).max(20),
  pricingType: z.enum(["fixed", "hourly"]),
  priceMinor: z.number().int().min(1).max(100000000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  deliveryDays: z.number().int().min(1).max(365).nullable(),
};

const optionalRating = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.coerce.number().finite().min(1).max(5).optional()
);

const optionalPricingType = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.enum(["fixed", "hourly"]).optional()
);

export const createServiceSchema = z
  .object(serviceFields)
  .strict()
  .refine(
    (service) =>
      service.pricingType !== "fixed" || service.deliveryDays !== null,
    {
      message: "Fixed-price services require an estimated delivery time",
      path: ["deliveryDays"],
    }
  )
  .refine(
    (service) =>
      service.pricingType !== "hourly" || service.deliveryDays === null,
    {
      message: "Hourly services cannot set a fixed delivery time",
      path: ["deliveryDays"],
    }
  );

export const updateServiceSchema = z
  .object({
    ...Object.fromEntries(
      Object.entries(serviceFields).map(([field, schema]) => [
        field,
        schema.optional(),
      ])
    ),
    status: z.enum(["active", "paused"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one service field is required",
  });

const optionalPrice = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.coerce.number().finite().min(0).max(1000000).optional()
);

export const serviceSearchSchema = z
  .object({
    q: z.string().trim().max(100).default(""),
    category: z.string().trim().max(80).optional(),
    skill: z.string().trim().max(50).optional(),
    pricingType: optionalPricingType,
    minRating: optionalRating,
    minPrice: optionalPrice,
    maxPrice: optionalPrice,
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default("USD"),
    sort: z.enum(["recent", "price_asc", "price_desc"]).default("recent"),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict()
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    {
      message: "Minimum price cannot exceed maximum price",
      path: ["minPrice"],
    }
  );
