# @devflow/worker

Background job consumer. The handler and process entry ran on 29 November 2026
and completed job `01a221d6-db90-70f9-9c1c-1a55820935f4`.

`package.json` declares `bullmq` `6.7.10` and `ioredis` `6.1.0`, the same pins as
the API. `src/main.ts` loads `REDIS_URL` and calls `startDomainEventsWorker`.
The API does not import this package.

## Why it is a separate process

The worker and the API have different failure modes and different scaling profiles.
A job that exhausts memory or blocks on a slow external API should not degrade HTTP
traffic, and we should be able to run more workers without running more API instances.
They share domain code through the monorepo, so the split costs very little.

## What it will own

- Activity feed records and notifications triggered by domain events
- GitHub webhook payload processing (the API only verifies, persists the delivery ID, and enqueues)
- Embedding generation and re-indexing for RAG
- Long-running agent executions
- Scheduled aggregation jobs

## The rule that keeps it maintainable

Queue processors coordinate; they do not hold business logic. A processor unpacks the
job payload, calls the relevant application service, and handles retry semantics.
Every job must be idempotent, because BullMQ delivers at least once.
