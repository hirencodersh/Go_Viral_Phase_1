import connectDB from "./config/database";
import { startMediaWorker } from "./services/mediaProcessor";

async function main() {
  await connectDB();
  const worker = startMediaWorker();
  worker.on("error", (error) => {
    console.error("Media worker connection error:", error.message);
  });
  await worker.waitUntilReady();
  console.log("Media processing worker connected to Redis and is ready");
  const shutdown = async () => {
    await worker.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void main().catch((error: unknown) => {
  console.error("Could not start media worker:", error);
  process.exit(1);
});
