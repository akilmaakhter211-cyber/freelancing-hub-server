import { createApp } from "./app.js";
import { env } from "./config/env.js";
import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";

async function startServer() {
  const app = createApp();

  try {
    await connectDatabase();
    const server = app.listen(env.port, () => {
      console.log(`FreelanceHub API listening on port ${env.port}`);
    });

    const shutdown = async (signal) => {
      console.log(`${signal} received, shutting down gracefully`);

      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });

      setTimeout(() => {
        void disconnectDatabase();
        process.exit(1);
      }, 10000).unref();
    };

    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });

    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });
  } catch (error) {
    console.error("Failed to start FreelanceHub API:", error.message);
    process.exit(1);
  }
}

void startServer();
