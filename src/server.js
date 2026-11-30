
import CRapp from "./app.js";
import { env } from "./config/env.js";

import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";

async function startServer() {
  try {
    // Connect MongoDB before starting server
    await connectDatabase();

    const server = CRapp.listen(env.port, () => {
      console.log(
        `FreelanceHub API listening on port ${env.port}`
      );
    });

    // Graceful shutdown
    const shutdown = async (signal) => {
      console.log(
        `${signal} received, shutting down gracefully`
      );

      server.close(async () => {
        try {
          await disconnectDatabase();

          console.log("MongoDB disconnected successfully");

          process.exit(0);
        } catch (error) {
          console.error(
            "Database shutdown error:",
            error.message
          );

          process.exit(1);
        }
      });

      setTimeout(() => {
        console.error("Server shutdown timeout");

        void disconnectDatabase().finally(() => {
          process.exit(1);
        });
      }, 10000).unref();
    };

    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });

    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });

  } catch (error) {
    console.error(
      "Failed to start FreelanceHub API:",
      error.message
    );

    process.exit(1);
  }
}

void startServer();
