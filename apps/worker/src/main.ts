import { existsSync } from "node:fs";
import path from "node:path";
import { startDomainEventsWorker } from "./domain-events.worker";
import { Worker } from "bullmq";

function findEnv(currDir: string): string | undefined {
  let dir = currDir;
  for (let i = 0; i < 6; i++) {
    const envPath = path.join(dir, ".env");

    if (existsSync(envPath)) return envPath;

    const parentDir = path.dirname(dir);

    if (parentDir === dir) {
      break;
    }

    dir = parentDir;
  }
  return undefined;
}

export function bootstrapWorkers() {
  const currDir = __dirname;
  const envPath = findEnv(currDir);

  if (envPath) process.loadEnvFile(envPath);

  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl?.trim()) {
    throw new Error("REDIS_URL is missing or empty");
  }

  return startDomainEventsWorker(redisUrl.trim());
}

async function main() {
  let worker: Worker;

  try {
    worker = bootstrapWorkers();
  } catch (error: unknown) {
    console.error("Worker startup failed:", error);
    process.exit(1);
  }

  const shutdown = async () => {
    try {
      await worker.close();
    } catch (error: unknown) {
      console.error("Failed to close worker", error);
      process.exit(1);
    }
    process.exit(0);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void main();
