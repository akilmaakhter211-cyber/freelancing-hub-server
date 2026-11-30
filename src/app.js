import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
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
    })
  );
  app.use(compression());
  app.use(cookieParser());
  app.post(
    "/api/v1/webhooks/stripe",
    express.raw({ type: "application/json", limit: "1mb" }),
    stripeWebhook
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.use("/api/v1", apiRouter);
  app.get("/", (req, res) => {
    res.json({ message: "Welcome to the API" });
  });
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const CRapp = createApp();

export default CRapp;
