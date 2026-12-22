import "dotenv/config";
import app from "./app";
import connectDB from "./config/database";
import { getConfig } from "./config/env";
import { ZodError } from "zod";
import { startMediaWorker } from "./services/mediaProcessor";
import { sessionService } from "./services/session.service";
import type { Worker } from "bullmq";
import type { Server } from "http";
import type { MediaProcessingJob } from "./services/mediaQueue";
import mongoose from "mongoose";

const startServer = async (): Promise<void> => {
  let server: Server | undefined;
  let mediaWorker: Worker<MediaProcessingJob> | undefined;
  let shuttingDown = false;

  try {
    const config = getConfig();

    await connectDB();

    if (process.env.REDIS_URL?.trim()) {
      // Initialize session service with Redis
      sessionService; // ensures connection is established
      mediaWorker = startMediaWorker();
      mediaWorker.on("error", (error) => {
        console.error("Media worker connection error:", error.message);
      });
      await mediaWorker.waitUntilReady();
      console.log("Media processing worker connected to Redis and is ready");
    } else {
      console.error("REDIS_URL is not set; media processing worker and session service were not started");
    }

    server = app.listen(config.PORT, () => {
      console.log(`Server running on http://localhost:${config.PORT}`);
      console.log(`Environment: ${config.NODE_ENV}`);
    });

    const shutdown = (signal: NodeJS.Signals): void => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`${signal} received; shutting down API and media worker`);

      void (async () => {
        try {
          const closeHttpServer = server
            ? new Promise<void>((resolve) => {
                server?.close((error) => {
                  if (error) console.error("Error while closing HTTP server:", error.message);
                  resolve();
                });
              })
            : Promise.resolve();
          await Promise.all([
            closeHttpServer,
            mediaWorker?.close(),
            sessionService.close(),
          ]);
          await mongoose.disconnect();
        } catch (error) {
          console.error("Error during graceful shutdown:", error);
          process.exitCode = 1;
        }
      })();
    };

    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error(
      "Server startup failed:",
      error instanceof ZodError
        ? error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ")
        : error instanceof Error
          ? error.message
          : "Unknown startup error"
    );
    process.exitCode = 1;
  }
};

startServer();
