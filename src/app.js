
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";

import { env } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import { apiRouter } from "./routes/index.js";
import { stripeWebhook } from "./modules/payments/payment.controller.js";

import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/error.middleware.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");

  app.use(helmet());

app.use(
  cors({
    origin: env.clientUrls,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
    ],
    optionsSuccessStatus: 204,
  })
);

  app.use(compression());
  app.use(cookieParser());

  // Ensure MongoDB connection before handling requests
  app.use(async (req, res, next) => {
    try {
      await connectDatabase();
      next();
    } catch (error) {
      console.error("Database connection failed:", error.message);

      return res.status(503).json({
        success: false,
        message: "Database connection failed",

      });
    }
  });

  // Stripe webhook
  app.post(
    "/api/v1/webhooks/stripe",
    express.raw({
      type: "application/json",
      limit: "1mb",
    }),
    stripeWebhook
  );

  app.use(express.json({ limit: "1mb" }));

  app.use(
    express.urlencoded({
      extended: true,
      limit: "1mb",
    })
  );

  // API routes
  app.use("/api/v1", apiRouter);

  // Root route

app.get("/", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Welcome to FreelanceHub API",

    environment: {
      NODE_ENV: env.nodeEnv,
      PORT: env.port,

      CLIENT_URL: env.clientUrl,
      CLIENT_URLS: env.clientUrls,

      MONGODB_URI: env.mongoUri
        ? "Configured"
        : "Missing",

      JWT_SECRET: env.jwtSecret
        ? "Configured"
        : "Missing",

      JWT_ACCESS_SECRET: env.jwtAccessSecret
        ? "Configured"
        : "Missing",

      JWT_REFRESH_SECRET: env.jwtRefreshSecret
        ? "Configured"
        : "Missing",

      CLOUDINARY: {
        CLOUD_NAME: env.cloudinary.cloudName
          ? "Configured"
          : "Missing",
        API_KEY: env.cloudinary.apiKey
          ? "Configured"
          : "Missing",
        API_SECRET: env.cloudinary.apiSecret
          ? "Configured"
          : "Missing",
      },

      EMAIL: {
        HOST: env.email.host || "Missing",
        PORT: env.email.port,
        USER: env.email.user ? "Configured" : "Missing",
        PASSWORD: env.email.password ? "Configured" : "Missing",
        FROM: env.email.from,
        TO: env.email.to || "Missing",
      },

      STRIPE: {
        SECRET_KEY: env.stripe.secretKey
          ? "Configured"
          : "Missing",
        WEBHOOK_SECRET: env.stripe.webhookSecret
          ? "Configured"
          : "Missing",
      },
    },
  });
});


  // Error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const CRapp = createApp();

export default CRapp;
