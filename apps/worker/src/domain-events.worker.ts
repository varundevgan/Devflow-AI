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

export function startDomainEventsWorker(redisUrl: string): Worker {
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

      const { issueId, organizationId } = readIssueCreated(job.data);
      console.log("issue.created", { issueId, organizationId });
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
