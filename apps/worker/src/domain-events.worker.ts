import { ActivityAction, Prisma, PrismaClient } from "@devflow/db";
import { PrismaPg } from "@prisma/adapter-pg";
import { Worker } from "bullmq";
import IORedis from "ioredis";

type IssueCreatedPayload = {
  issueId: string;
  organizationId: string;
};

function readIssueCreated(data: unknown): IssueCreatedPayload {
  if (typeof data !== "object" || data === null) {
    throw new Error("issue.created job data must be an object");
  }

  const { issueId, organizationId } = data as Record<string, unknown>;

  if (typeof issueId !== "string" || issueId.length === 0) {
    throw new Error("issue.created job is missing issueId");
  }

  if (typeof organizationId !== "string" || organizationId.length === 0) {
    throw new Error("issue.created job is missing organizationId");
  }

  return { issueId, organizationId };
}

export function openWorkerPrisma(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
  });
  return new PrismaClient({ adapter });
}

export async function recordIssueCreated(
  prisma: PrismaClient,
  input: IssueCreatedPayload,
): Promise<"created" | "already-recorded"> {
  try {
    await prisma.activity.create({
      data: {
        issueId: input.issueId,
        organizationId: input.organizationId,
        action: ActivityAction.ISSUE_CREATED,
        dedupeKey: input.issueId,
      },
    });
    return "created";
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return "already-recorded";
    }
    throw error;
  }
}

export function startDomainEventsWorker(redisUrl: string, prisma: PrismaClient): Worker {
  const connection = new IORedis(redisUrl, {
    maxRetriesPerRequest: null,
  });
  // ioredis emits connection failures as events. With no listener, Node
  // treats that as an unhandled error and exits. The Worker also emits
  // "error" for the same failures.
  connection.on("error", () => undefined);

  const worker = new Worker(
    "domain-events",
    async (job) => {
      if (job.name !== "issue.created") {
        throw new Error(`No handler for job ${job.name}`);
      }

      const payload = readIssueCreated(job.data);
      const result = await recordIssueCreated(prisma, payload);
      if (result === "already-recorded") {
        console.log("issue.created already recorded", payload);
        return;
      }
      console.log("issue.created", payload);
    },
    { connection },
  );

  worker.on("completed", (job) => {
    console.log(`Job ${job.id} completed`);
  });

  worker.on("failed", (job, error) => {
    console.error(`Job ${job?.id} failed:`, error);
  });

  worker.on("error", (error) => {
    console.error("Worker error:", error);
  });

  return worker;
}
