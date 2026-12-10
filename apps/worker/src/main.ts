import { existsSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@devflow/db";
import { Worker } from "bullmq";
import { startDomainEventsWorker, openWorkerPrisma } from "./domain-events.worker";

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

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is missing or empty`);
  }
  return value;
}

export async function bootstrapWorkers(): Promise<{ worker: Worker; prisma: PrismaClient }> {
  const currDir = __dirname;
  const envPath = findEnv(currDir);

  if (envPath) process.loadEnvFile(envPath);

  const redisUrl = requireEnv("REDIS_URL");
  const databaseUrl = requireEnv("DATABASE_URL");
  const prisma = openWorkerPrisma(databaseUrl);

  try {
    // $connect does not open a Postgres connection with the pg adapter.
    // SELECT 1 does, so a bad DATABASE_URL fails at boot.
    await prisma.$queryRaw`SELECT 1`;
    const worker = startDomainEventsWorker(redisUrl, prisma);
    return { worker, prisma };
  } catch (error) {
    await prisma.$disconnect();
    throw error;
  }
}

async function main() {
  let worker: Worker;
  let prisma: PrismaClient;

  try {
    ({ worker, prisma } = await bootstrapWorkers());
  } catch (error: unknown) {
    console.error("Worker startup failed:", error);
    process.exit(1);
  }

  const shutdown = async () => {
    try {
      await worker.close();
      await prisma.$disconnect();
    } catch (error: unknown) {
      console.error("Failed to shut down worker", error);
      process.exit(1);
    }
    process.exit(0);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void main();
