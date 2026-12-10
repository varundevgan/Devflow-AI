# DevFlow AI — Agent Handoff

**Last verified:** 4 December 2026. Pull request #13 is merged to
`main` at `d37e13a`. Checked out `activity-issue-created` from that
commit. The activity migration and the worker insert are committed on this branch.
Migration `20261203004146_add_activities` is applied locally.
`activities.dedupe_key` is unique. The issue foreign key is
`(issue_id, organization_id)` → `issues(id, organization_id)` on
delete cascade. `actor_id` is nullable, `ON DELETE SET NULL`.
`@devflow/worker` typecheck passed 4 December 2026. A direct call
inserted `01a2223c-331c-77b2-b91d-a67e34a9a8fd`, a second call
returned already-recorded, and a mismatched organization threw
`P2003` with no row. The running worker then consumed
`01a221f9-789b-75e8-9e1a-c988c31348f5` and logged `issue.created`.
Both rows have `actor_id` null. `GET
.../issues/:issueId/activities` is written. `can(role, "read",
"activity")` is `VIEWER`, in the guard and in
`ActivitiesService`. The service calls `IssuesService.getIssue`,
then lists `activities` for that `issueId` and `organizationId`,
newest first, take 100. The body is `id`, `action`, `actorId`,
`createdAt`. Probed 4 December 2026 against `localhost:4000` as
`queue-probe@example.com`: issue `01a221f9-789b-75e8-9e1a-c988c31348f5`
returned 200 with one `ISSUE_CREATED` row and `actorId` null. A
new issue returned 200 `[]` and was then deleted. An unknown
issue id returned 404. No cookie returned 401. `@devflow/api` typecheck passed.
The issue page loads `.../issues/:issueId/activities` after the
issue is ready, the same way it loads comments, and renders that
list above the comments. `ISSUE_CREATED` is the line `Issue created`.
`actorId` is not shown. An empty list renders nothing. Probed
10 December 2026 in the browser on
`01a221f9-789b-75e8-9e1a-c988c31348f5`: `#1 Redis down probe`
showed `Issue created` above `No comments`. `@devflow/web`
typecheck passed. Do not rewrite that list. Pull request
#9 is `1cee1ba`. The issue page can
edit a comment. `PATCH` returns the row, and the page replaces
that comment from the response. Probed in the browser the same
day on issue `#2`: a whitespace save showed `Enter a comment`
and made no request; saving `Edited from the issue page`
replaced the text and the only new request was the PATCH. The
comment was restored to `Posted from the issue page`, and a
reload still showed that. This branch also adds the organization
labels page. It lists labels and creates one from the POST
response, without a follow-up GET. `@devflow/web` typecheck
passed. Probed the same day: a blank name showed `Enter a label
name` and made no request; `probe-label` appeared between `beta`
and `zeta` and the input cleared; a second `alpha` showed the
409 message and left the list unchanged. That probe label was
deleted through the existing label DELETE route, and a reload
showed `alpha`, `beta`, `zeta`. Do not rewrite `LabelsService`,
`CommentsService`, the comment form, or the label controls. The
issue page can also edit the title. The heading keeps the saved
title. Save sends `PATCH` with `{ title }`. On 200 the page
replaces the issue from that body and does not GET again. Whitespace
shows `Enter a title` and makes no request. Probed 25 November 2026
on a throwaway issue: whitespace left `#1 Original title` and
recorded no fetch; `Edited from the issue page` updated the heading,
and the only new request was that PATCH; a reload still showed it.
The title was then saved back to `Original title`. The throwaway
organization is still in the dev database. `@devflow/web` typecheck
passed. Do not rewrite that form or `IssuesService.updateIssue`.
The queue slice is on `main`. The worker consumer is written on
`worker-issue-created` and consumed the waiting job on 29 November 2026.
`bullmq` `6.7.10` is installed on `@devflow/api`. `REDIS_URL` is read
by `AppConfig`. `createIssue` enqueues `issue.created` after the
transaction commits. `QueueService` constructs an `ioredis` `6.1.0`
client and passes that instance to BullMQ. `@devflow/api` typecheck
passed 28 November 2026. An earlier probe returned 201 with an empty
Redis because BullMQ could not `require('ioredis')`. After the client
change, `Probe after ioredis` returned 201 and
`HGETALL bull:domain-events:<issue id>` showed `name` `issue.created`
with that issue id and organization id. The Redis-down create was
probed 28 November 2026: with `devflow-redis` stopped, the create
logged `Failed to enqueue issue.created` (`ECONNREFUSED` on port
6379) and the issue row `Redis down probe`
(`01a221f9-789b-75e8-9e1a-c988c31348f5`) was committed. After
`docker start`, `LRANGE bull:domain-events:wait 0 -1` contained
only `01a221d6-db90-70f9-9c1c-1a55820935f4`. `QueueService` sets
`maxRetriesPerRequest` to `1`. A second down probe the same day,
`Redis down probe retry 1`
(`01a2223c-331c-77b2-b91d-a67e34a9a8fd`), returned 201 in 1.64
seconds. The log was `MaxRetriesPerRequestError` with limit `1`.
After restart, `wait` was still only the older job. On 29 November 2026 that id was still the only entry in `wait`
until the worker started. The handler logged `issue.created` with
that issue id and organization `01a221d6-da7c-713c-a991-bf946f243cbc`,
then `Job 01a221d6-db90-70f9-9c1c-1a55820935f4 completed`. `wait`
was empty. `ZRANGE bull:domain-events:completed 0 -1` returned
that id. The job hash has `finishedOn` and `returnvalue` `null`.
The transactional outbox
is deferred until a dropped job would hide a visible side effect.
Section 10.
Where this document and the code disagree, **the code is right and this document is
stale** — fix the document.

> **If you are a new agent: read section 10 first.** It tells you exactly what to do
> before writing anything.
>
> [`AGENTS.md`](AGENTS.md) is the companion file: **how to work with Varun** (the
> teach-first workflow, review rules, teaching style). This file is **what the project
> is** (state, architecture, decisions, constraints). Read both.

---

## 1. Project overview

**DevFlow AI** is an AI-powered engineering operations platform for software teams. It
combines issue tracking (Linear/Jira-like), incident management, deployment tracking and
GitHub activity into one multi-tenant system, and layers an AI agent on top that answers
questions using the application's own authorized APIs.

**Purpose.** This is a portfolio project for Varun, a full-stack developer with ~2 years
of professional experience. It exists to demonstrate real engineering judgement —
system design, multi-tenancy, async processing, AI architecture, security, testing — and
equally to *teach him* those things as it is built. Shipping fast is explicitly not the goal.

**What makes it technically interesting.** Three things, in order:

1. **The AI agent has no privileged database access.** It calls the same application
   services, through the same authorization checks, as an HTTP request. There is no
   "AI admin" role. A prompt-injected document can make the model *attempt* a
   cross-tenant action; it cannot make the authorization guard approve one.
2. **Tenant isolation is treated as the highest-severity risk** and gets its own test
   suite, its own schema conventions, and explicit request-context plumbing.
3. **The event/worker boundary** — deciding what is synchronous, what is queued, and
   how to avoid the transactional-outbox trap.

Everything else (CRUD for issues, labels, sprints) is competent but ordinary. The three
above are the story.

**Current scope.** Narrowed from an original 36-phase plan to **15 milestones**
(section 5). Sprints, engineering analytics and MCP are documented as future work.
Currently in **Milestone 5**. Register, login, refresh rotation,
organizations, membership, `can()`, the organization isolation test,
project create, list, and get, and issue create, list, get, title
update, and delete are on `main` at `e92e487`. The `comments` table is
migrated. Comment create is implemented on branch `comments` and is not
committed yet. Comment list, soft-delete, and author edit are
implemented. Labels migration `20261111014730_add_labels` is applied.
Attach-label is written, typechecks, and was probed 16 November
2026. Listing labels on one issue is implemented and was probed
16 November 2026: empty 200 `[]`, names ascending as `{ id, name }`,
viewer GET 200, viewer POST 403, other-project issue 404, no cookie
401, non-member 404. Detach-label returns 204 when the issue
is in this project and organization, including when the join row
is already gone. A missing issue is still 404. The `labels` row
stays. Probed 22 November 2026. Do not rewrite it.
See section 10.

---

## 2. Current architecture

Full detail lives in [`docs/architecture.md`](docs/architecture.md). This is the summary.

### Processes

Three deployable processes, two backing services. **Not microservices.**

```text
Browser (Next.js)
   │ HTTPS, httpOnly cookies          │ WebSocket
   ▼                                  ▼
apps/api — NestJS
   controllers → guards → services → Prisma
   Socket.IO gateway (rooms: org / project / user)
   AI subsystem (agent, tools, retrieval)
   │            │                │
   ▼            ▼                ▼
PostgreSQL    Redis          GitHub API / LLM provider
+ pgvector    BullMQ queues
   ▲          Socket.IO adapter
   │          rate limits
   │             │
   │        apps/worker — NestJS standalone
   └────────  notifications, activity, webhooks,
              embeddings, long agent runs
```

### Frontend

Next.js App Router, TypeScript, Tailwind, shadcn/ui, TanStack Query, React Hook Form,
Zod. Server components for reads, client components only where interactivity demands it.
The web app holds **no business logic** and **no authorization logic** — frontend checks
are UX, never security.

### Backend

NestJS. Controllers are thin (HTTP translation only); business logic lives in services.
Dependency injection throughout. REST, documented with OpenAPI/Swagger.

### Database

PostgreSQL + Prisma. Conventions:

- **Every organization-owned table carries `organizationId` directly**, even when it is
  derivable through a relation. Tenant filters stay single-table, composite indexes stay
  possible, and the isolation check is visible in every query.
- **snake_case column and table names** via `@map` / `@@map`, because we will write raw
  SQL for vector search and analytics.
- Soft deletion for comments and projects. Deleting a user nulls assignments but
  preserves authored history.
- Enums in the schema, not lookup tables.

### Redis / BullMQ — *queue producer is on main; worker consumed one `issue.created` job on 29 November 2026*

Redis is the queue backbone, Socket.IO adapter and rate-limit store. It is explicitly
**not a cache** — caching before measuring is how you get stale-data bugs for a
performance problem you did not have.

### API / worker separation — *worker process ran on 29 November 2026 and completed the waiting job*

Different failure modes and scaling profiles: a worker OOM must not drop HTTP traffic.
They share domain code through the monorepo.

**Critical rule: enqueue only *after* the database transaction commits.** Enqueueing
inside the transaction lets a worker pick up a job and query a row that does not exist
yet, or will never exist if the transaction rolls back. We accept the small window where
commit succeeds and enqueue fails.

**Transactional outbox — implement later, not in the queue slice.** Decided 27 November
2026. Postgres and Redis cannot commit together. The outbox writes the "publish this
job" row in the same transaction as the domain row. A poller then adds the BullMQ job
and marks that row published. A second add of the same `jobId` is a no-op, which is
why jobs stay idempotent either way. Build it when a dropped job would hide something
a person can notice, such as an activity row. Until then a lost `issue.created` job
loses nothing visible: the issue row is already committed. Do not add the outbox
table, the poller, or a second write on create in `queue-connection`.

Every job must be **idempotent** — BullMQ delivers at least once.

### WebSockets / realtime — *not yet implemented (milestone 7)*

Socket.IO, chosen over raw `ws` for rooms, reconnection, acknowledgements and a Redis
adapter for horizontal fan-out. Used **only** where a user would otherwise see stale
data: board changes, comments on an open issue, notification badges, streamed agent
output. Normal CRUD stays HTTP.

The worker cannot hold a socket (browsers connect to the API), so it publishes to Redis
and the adapter fans out to whichever API instance owns that client's connection.
Authorization happens at handshake *and* again at room-join — a socket authenticated for
org A must not be able to join a room in org B.

### GitHub integration — *not yet implemented (milestone 13)*

OAuth for repository linking; webhooks for pull requests, commits, reviews, deployments.

Webhook handler does exactly three cheap things and returns 202: verify the HMAC
signature, insert a delivery row keyed by GitHub's delivery UUID (a unique constraint
makes redelivery a no-op), enqueue a job. GitHub times out at 10 seconds and retries, so
parsing and persisting inside the request handler is how you get duplicate data.

Treat all payloads as untrusted. Order by GitHub's event timestamp, not arrival order.

### AI architecture — *not yet implemented (milestones 9–12)*

```text
AgentService.run(actor, conversationId, message)
     │  actor = { userId, orgId, role } — the SAME context an HTTP request carries
     ▼
 1. Input guardrails
 2. Retrieve context (pgvector, org-filtered)
 3. LLM call with tool schemas
 4. Tool loop: Zod validate → authorize → domain service → Prisma
 5. Mutating tool? → ApprovalRequest, pause for human
 6. Record AiToolCall + tokens + cost + trace
 7. Output guardrails + citation assembly
```

**Provider layer:** the Vercel AI SDK, wrapped by an `LlmGateway` owning per-task model
selection, timeouts, retries, token/cost recording and tracing. **Anthropic in
production, Ollama for local development and evaluation runs** (decided). Domain code
never imports the SDK directly.

Note: Anthropic has no embeddings API, so the embedding provider differs from the chat
provider. **The embedding dimension is baked into the pgvector column type** — changing
embedding models later requires a migration plus a full re-index. Treat it as a one-way
door and decide deliberately at milestone 10.

### RAG / pgvector — *not yet implemented (milestone 10)*

pgvector inside PostgreSQL rather than a separate vector database, so retrieval results
live in the same database as the permission metadata we must filter on. Sources:
documents, ADRs, runbooks, postmortems, issues, incidents.

**Retrieval must never cross organizations.** Metadata filtering before similarity.
Expect to need hybrid search (vector + PostgreSQL full-text) — naive chunking plus pure
cosine similarity retrieves plausible-but-irrelevant text often, and the failure is
invisible without an evaluation set.

### Agents / memory — *not yet implemented (milestones 11, and memory later)*

Bounded tool-calling loop with a hard iteration cap. Memory has explicit retention,
scope and deletion rules — it is not an excuse to store unlimited user data.

### MCP — *deferred, out of current scope*

When built, MCP is a **fourth entry point** (alongside HTTP, WebSocket and the internal
agent) over the *same* `ToolRegistry`. It adds a transport and an auth mechanism. It must
not contain a single line of business logic.

### Authentication — *partial (milestone 2)*

**Implemented and verified 2 Oct 2026** against the running API:

- `POST /auth/register` and `POST /auth/login`. Zod `safeParse` in the controller; failure
  throws `BadRequestException` with field messages. The password is not logged and is not
  trimmed.
- `UserService.registerUser` hashes with Node `crypto.argon2` (`argon2id`, 19 MiB, 2
  passes, parallelism 1) and stores a PHC string in `password_hash`. The response omits
  `passwordHash`. Duplicate email returns 409, including the `P2002` race.
- `loginUser` re-derives the key with the salt stored in that PHC string and compares with
  `timingSafeEqual`. An unknown email and a wrong password both return 401
  `Invalid email or password`. The unknown-email path still runs Argon2, against a dummy
  hash, so it does not return faster.
- `bcrypt` is not an API dependency and is not listed in `pnpm-workspace.yaml`.
  Do not install `bcrypt`.

**Implemented and verified 4 Oct 2026** against the running API (`POST /auth/login`,
201). The JSON body was the public user fields. Two `Set-Cookie` headers came back:

- `refresh_token`: 32 random bytes as hex. `loginUser` stores the SHA-256 of that hex
  string in `token_hash`, a new `randomUUID()` `familyId`, `expiresAt` 30 days out,
  and `userId` from the authenticated row. Cookie flags: `httpOnly`, `sameSite=lax`,
  `path=/`, `maxAge` 30 days. `secure` only when `AppConfig.isProduction`.
- `access_token`: HS256 JWT from `generateAccessToken` in `access.token.ts`. Header
  `alg`/`typ` are fixed literals. Payload is `sub` (user id), `iat`, and `exp` (15
  minutes, in seconds). Same cookie flags, `maxAge` 900 seconds. The raw JWT is not
  in the JSON body.
- `cookie-parser` is mounted in `main.ts`. It parses an incoming `Cookie` header.
  `res.cookie` writes `Set-Cookie`. `ACCESS_TOKEN_SECRET` is required and at least 32
  characters. `@devflow/api` typecheck passed the same day.
- `verifyAccessToken` recomputes HMAC-SHA256 before reading JSON, rejects a bad
  signature, a non-object header, `alg` other than `HS256`, a missing or non-string
  `sub`, and a missing, non-numeric, or expired `exp`. It returns `{ userId }` or
  throws `InvalidAccessTokenError`. `AccessTokenGuard` on `GET /auth/me` calls it
  and answers 401 for a missing cookie or that error. Other throws stay 500s.

Nest's `@Post` default still makes a successful login **201**.

**Refresh rotation is committed** in `59a4f35`. Do not rebuild it. The design below is what that commit implements:

- Opaque **refresh token** rotation on every use, with **family-based reuse detection**.
  Replaying an already-rotated token revokes the entire family. A new login keeps
  generating a new `familyId`. Copy `familyId` only inside rotation.
- The access token carries `userId` **only, never roles**. A JWT cannot be un-issued, so
  embedded roles go stale and become a privilege bug. Roles are looked up per request.
- Nothing in `localStorage`.
- Known edge case: concurrent requests from multiple browser tabs can both present the
  same refresh token and trigger a false reuse alarm. Handle with a short grace window
  on the just-rotated token.

### Multi-tenancy

Organizations are first-class. A user belongs to many organizations with different roles.

Org ID travels in the **URL path** (`/orgs/:orgId/...`), is verified against
`OrganizationMember` by a guard, and the guard attaches `{ orgId, role }` to the request
context. Services read the org from that context, **never from the request body**.

Missing membership returns **404, not 403**, so existence cannot be probed.

**Per-request context is passed explicitly as a function parameter**, never stored on a
singleton service field (that is a cross-tenant data leak under concurrency — see
section 6) and never hidden in `AsyncLocalStorage`. ALS is reserved for request IDs and
log correlation, where invisibility is harmless.

### RBAC

`OWNER ⊃ ADMIN ⊃ DEVELOPER ⊃ VIEWER`.

Implemented as a **pure function** `can(role, action, resource)` over an explicit
permission matrix, wrapped by a guard and decorator. Purity makes the code that decides
who may delete things exhaustively unit-testable in milliseconds.

### Audit logging

Append-only `AuditLog` from the MVP onward: actor, actorType (`USER | AI_AGENT | SYSTEM`),
organization, action, resource, timestamp, metadata. Never store secrets in it.

---

## 3. Architectural decisions and why

Each of these was argued, not assumed. Do not silently reverse one.

| Decision | Why | Cost we accepted |
| --- | --- | --- |
| **Modular monolith** | One developer, one database, no divergent scaling need. Microservices buy distributed failure modes for nothing. See [ADR 0001](docs/adr/0001-modular-monolith.md) | Boundaries are convention, not compiler-enforced |
| **Separate API and worker processes** | Genuinely different failure modes and scaling profiles; a worker OOM must not drop HTTP traffic | Two processes to run locally |
| **Module owns its tables** | A module may query **only its own tables**. Cross-domain access goes through an exported service or an event. `IssuesService` may call `MembershipService.requireRole(...)`; it may **never** call `prisma.organizationMember.findFirst(...)` | Requires discipline and review; eventually a lint rule |
| **`MembershipService` is the authorization boundary** | One place resolves "is this user in this org, and with what role?" Duplicating that query across modules means N places to get tenant isolation wrong | An extra indexed query per request |
| **AI dependency direction** | `AiModule` depends on domain modules; **no domain module depends on `AiModule`**. Keeps deterministic core independent of probabilistic layer | AI features cannot be triggered from inside domain services; they call in from outside |
| **AI tools use normal authorization** | Tools call domain services with the user's own `{ userId, orgId, role }`. No service-role client, no AI-admin bypass | Agent can do strictly less than a human admin — correct |
| **MCP reuses the existing tool registry** | Same validation and authorization layer; MCP is transport only | MCP cannot expose anything the internal agent cannot |
| **REST, not GraphQL** | Predictable caching, simple auth per endpoint, OpenAPI tooling. No client-shape problem that GraphQL solves | Some over-fetching; revisit only with a concrete reason |
| **Sync vs async** | Anything the user waits for is synchronous HTTP. Side effects (activity, notifications, embeddings, webhooks, long AI runs) are queued | Derived data is eventually consistent; UI must not pretend otherwise |
| **Webhook idempotency** | Unique index on GitHub's delivery UUID; handler verifies, records, enqueues, returns 202 | Duplicate deliveries are a cheap no-op |
| **Realtime only where it earns its place** | WebSockets for stale-data problems, HTTP for everything else | Two transports to reason about |
| **PostgreSQL + pgvector, one database** | Retrieval results live beside the permission metadata we filter on; one backup story, one transaction boundary | pgvector needs index tuning at large scale |
| **Prisma** | Type-safe queries, reviewable SQL migrations | Weak at complex analytics → drop to `$queryRaw` deliberately |
| **Zod over class-validator** | One library for env validation, DTOs, webhook payloads and AI tool schemas; infers TypeScript types from the same declaration, so type and check cannot drift. The Vercel AI SDK uses it natively | Not the NestJS default, so needs a pipe to integrate |
| **No `@nestjs/config`** | Node 20.12+ has `process.loadEnvFile()`; `ConfigService.get()` is stringly-typed and returns `T \| undefined`. We parse once into a typed frozen `AppConfig` class | Diverges from most NestJS tutorials |
| **Config validated at boot, fail fast** | Misconfiguration surfaces at startup, in CI, not at 3am on a rare code path | Loses graceful degradation: one missing optional var kills the whole process. So genuinely optional config must be `.optional()` in the schema |
| **Real env vars beat `.env`** | Verified behaviour of `process.loadEnvFile`. A stray `.env` on a host can never shadow injected production config | None |
| **Unguessable IDs are not authorization** | UUIDs reduce the blast radius of an authorization failure and stop enumeration; they do **not** replace the tenant check | Slightly larger keys |
| **Three global modules maximum** | `@Global()` is for cross-cutting infrastructure (config, logging, database). Domain modules never qualify — globals destroy the dependency graph as documentation and bypass circular-dependency detection | — |

---

## 4. Current repository state

**Git, re-checked 28 November 2026:** `origin/main` is `6f6b009`, the
merge of pull request #11. The local checkout is `queue-connection` at
that commit. The enqueue files, `package.json`, `pnpm-lock.yaml`, and
`HANDOFF.md` are dirty. The rest of this section is the 8 November
snapshot and is stale on the branch name.

**Verified by inspection on 8 Nov 2026** (git and `prisma migrate status`). Row counts were not re-queried. `main` and `origin/main` are at `e92e487`. The working branch is `comments` at that same commit, with no upstream. `prisma migrate status` reported 7 migrations and "Database schema is up to date." `HANDOFF.md` is dirty once this paragraph is saved. Node, pnpm, and TypeScript were not re-checked this turn; the last check was Node 25.1.0, pnpm 10.33.2, TypeScript 6.0.3. Older SHA notes below this paragraph were not re-checked.

### Toolchain actually installed

| Tool | Version | Note |
| --- | --- | --- |
| Node | **25.1.0** | ⚠️ Prisma prints "only supports 20.19+, 22.12+, 24.0+". **Recommend Node 24 LTS.** |
| pnpm | 10.33.2 | Pinned via `packageManager` in root `package.json` |
| TypeScript | **6.0.3 installed** | Declared as `^6.0.3` (caret, so 6.x can float). TS 7.0 ships only the `tsc` binary — no programmatic compiler API — and the Nest CLI refuses it. Do **not** upgrade to 7.x until 7.1 |
| NestJS | 12.0.3 | |
| Prisma CLI + client | **7.10.0 (exact pin)** | |
| `@prisma/adapter-pg` / `pg` | 7.10.0 / ^8.23.0 | Prisma 7 requires a driver adapter |
| Zod | 4.6.5 | |
| Turborepo | 2.11.2 | Uses the `tasks` key (v2 syntax) |
| Prettier | 3.9.8 | |
| PostgreSQL | **18.3, native Windows install** (not Docker) | |
| Docker | **NOT INSTALLED** | WSL2 also not installed |

### Files that exist

```text
HANDOFF.md                      ← this file
README.md
docker-compose.yml              written, never run (Docker absent). Specifies pg16 —
                                  MISMATCH with local PG 18, align when adopting Docker
package.json                    root scripts, packageManager pin
pnpm-workspace.yaml             workspace globs + onlyBuiltDependencies
turbo.json                      task graph
.env / .env.example             .env exists locally (gitignored)
.npmrc .editorconfig .gitignore .prettierrc.json .prettierignore

apps/api/                       ✅ RUNS
  package.json  tsconfig.json  tsconfig.build.json  nest-cli.json
  src/main.ts                   bootstrap, cookie-parser, CORS, reads port from AppConfig
  src/app.module.ts             composition root: Config, Health, Prisma, User, Auth,
                                Organization
  src/config/env.schema.ts      Zod schema: NODE_ENV, API_PORT, DATABASE_URL, ACCESS_TOKEN_SECRET,
                                CORS_ORIGIN (an origin, no path)
  src/config/load-env.ts        upward .env search + validation, throws on invalid
  src/config/app-config.ts      typed frozen config class, own DI token
  src/config/config.module.ts   @Global
  src/health/health.{module,controller,service}.ts   GET /health, GET /health/ready
  src/infra/prisma/             PrismaModule (@Global) + PrismaService (driver adapter)
  src/modules/users/            UserService: registerUser, loginUser, refresh-token insert
  src/modules/auth/             AuthModule imports UserModule and mounts AuthController
                                POST /auth/register, POST /auth/login
                                register.schema.ts, login.schema.ts
                                access.token.ts: sign and verify the access JWT
                                access-token.guard.ts: AccessTokenGuard on GET /auth/me
                                POST /auth/refresh: rotation, reuse detection, grace window
  src/common/can.ts             pure can(role, action, resource). Committed.
                                organization, project, issue, and comment.
                                Comment `create`, `read`, `update`, and
                                `delete` are `VIEWER`. Update and delete
                                mean "a comment they authored."
  src/modules/organizations/    POST /orgs, GET /orgs/:orgId, DELETE /orgs/:orgId
                                MembershipService, OrgMemberGuard, PermissionGuard
                                On main. Behavior was checked against a running API
                                on 25 Oct 2026: member GET 200, owner DELETE 204,
                                repeat DELETE 404, non-member 404, no cookie 401,
                                viewer DELETE 403
  src/modules/projects/         POST/GET /orgs/:orgId/projects, GET one project
  src/modules/issues/           POST, GET list, GET one, PATCH title, DELETE.
                                On main in 196fb87. Probed 8 Nov 2026.
                                IssuesModule exports IssuesService.
  src/modules/comments/         POST, GET, PATCH, and DELETE
                                .../comments/:commentId. Uncommitted.
                                Edit probed 9 Nov 2026: PATCH returns the
                                updated row, body trimmed, authorId
                                unchanged, deletedAt stays null. Service
                                calls can(role, "update", "comment").
  test/                         organization-isolation.test.ts. Not empty.

apps/web/                       ✅ Next.js 16.3.6 shell, exact pins with React 19.3.0
  next.config.ts                agentRules: false
  src/app/layout.tsx            root layout
  src/app/page.tsx              GET / renders without calling the API
  next-env.d.ts                 gitignored; `next dev` and `next typegen` rewrite it

apps/worker/                    ✅ package shell, handler, and process entry. Ran 29 Nov 2026.
  package.json                  @devflow/worker. bullmq 6.7.10, ioredis 6.1.0.
                                Do not import this package from apps/api.
  src/domain-events.worker.ts   Worker on queue domain-events.
                                maxRetriesPerRequest null. issue.created logs
                                issueId and organizationId. A missing or
                                non-string id throws. Any other job name throws.
                                Returns the Worker. Does not call Prisma.
  src/main.ts                   Walks up for .env, then reads REDIS_URL.
                                A missing file is allowed. A missing or empty
                                REDIS_URL throws. Calls bootstrapWorkers.
                                SIGINT and SIGTERM call worker.close().

packages/db/                    ✅ typechecks
  package.json                  prisma 7.10.0, @prisma/client, adapter-pg, pg, dotenv-cli
  prisma.config.ts              Prisma 7 config: schema path, migrations path, datasource url
  prisma/schema.prisma          User, RefreshToken, Organization, OrganizationMember,
                                Project, Issue, Comment. Committed on main.
  prisma/migrations/            20260926061922_init_users
                                20260927111954_add_user_password_hash
                                20261002104809_add_refresh_token (applied, committed)
                                20261014153041_add_organizations (applied)
                                20261028025052_add_projects (applied)
                                20261108022429_add_issues (applied, committed)
                                20261108153321_add_comments (applied, committed)
  src/index.ts                  re-exports @prisma/client
packages/contracts/             ✅ typechecks, but src/index.ts is `export {}` — empty
packages/eslint-config/         package.json + base.js. ESLint is NOT INSTALLED anywhere
packages/tsconfig/              base / library / nestjs / nextjs — all in use

docs/architecture.md            process and security model match; the milestone
                                  table in section 7 still marks milestone 1 as "Next"
docs/adr/0001-modular-monolith.md
docs/setup.md
.github/workflows/ci.yml        typecheck api, db, contracts, and web after next typegen
```

### Database state (verified by querying it)

Re-queried 5 October 2026: `\dt`, `pg_extension`, `_prisma_migrations`, and
`count(*)` from `users` and `refresh_tokens`. Emails, server version, role
attributes, `citext`, and `pg_available_extensions` were **not** re-checked.
Installed extensions are still `plpgsql` only.

- PostgreSQL **18.3** running as a Windows service on `localhost:5432`. (version not re-checked)
- Role `devflow` exists: `CREATEDB = true`, `SUPERUSER = false`. (CREATEDB is needed for
  Prisma's *shadow database* during `migrate dev`; production uses `migrate deploy`,
  which does not need it. Role attributes not re-checked.)
- Database `devflow` exists. Connected as `devflow` on `localhost`.
- Tables (re-queried 15 Oct 2026): `_prisma_migrations`, `users`, `refresh_tokens`,
  `organizations`, and `organization_members`. Applied migrations:
  `20260926061922_init_users` (26 Sep 2026),
  `20260927111954_add_user_password_hash` (27 Sep 2026, 16:49),
  `20261002104809_add_refresh_token` (2 Oct 2026, 16:18), and
  `20261014153041_add_organizations` (14 Oct 2026, 21:00).
- **Run `pnpm --filter @devflow/db generate` after every migration.** On 15 Oct 2026 the
  migration had been applied but the generated client was still from 2 Oct, so
  `prisma.organization` and `prisma.organizationMember` did not exist in TypeScript.
  Regenerating fixed it.
- `users.password_hash` is `text NOT NULL` with no default. **2 rows** on 5 Oct 2026.
  Emails were not re-queried. The 4 Oct check recorded `ada@example.com` /
  `Ada Lovelace`, inserted by a local register call. Password used then was
  `correct-horse`. Registering that email again returns 409.
- `refresh_tokens`: `token_hash` text unique, `user_id` uuid FK to `users(id)`
  `ON DELETE CASCADE`, `family_id` uuid not null, `expires_at` not null, `revoked_at`
  nullable, indexes on `family_id` and `user_id`. A 6 Oct 2026 probe of
  `POST /auth/refresh` rotated a live token: the presented row was revoked, the
  successor copied `family_id`, and replaying the old cookie returned 401
  without revoking the successor.
- Installed extensions: `plpgsql` only. **`citext` is NOT installed.** (not re-checked)
- **`vector` is NOT AVAILABLE** in `pg_available_extensions` — pgvector is not bundled
  with the Windows installer and building it natively is unpleasant. (not re-checked)

### Configuration state

Single root `.env`, copied from `.env.example`, holding `NODE_ENV`, `DATABASE_URL`,
`REDIS_URL`, `API_PORT`, `CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`.

`NODE_ENV`, `API_PORT`, `DATABASE_URL`, `ACCESS_TOKEN_SECRET`, and `CORS_ORIGIN`
are in the Zod schema. **The schema only contains variables that code actually
reads.** `PrismaService` reads `DATABASE_URL`. `main.ts` reads `CORS_ORIGIN` and
   passes it to `enableCors` with `credentials: true`. Probed 21 November
   2026 against `localhost:4000`: preflight and `GET /health` from
   `Origin: http://localhost:3000` returned
   `Access-Control-Allow-Origin: http://localhost:3000` and
   `Access-Control-Allow-Credentials: true`. A different `Origin`
   still received the configured origin, which the browser rejects.
   `REDIS_URL` joins at milestone 6.

`packages/db` reads `DATABASE_URL` via `dotenv -e ../../.env` in its package scripts.
`apps/web/next.config.ts` walks upward from `process.cwd()` and calls
`process.loadEnvFile` on the root `.env`. Client code may read
`process.env.NEXT_PUBLIC_API_URL` only. The other variables in that file
stay on the server.

### What is implemented / partial / missing

**Implemented and verified working**
- Monorepo: pnpm workspaces + Turborepo, shared tsconfig and Prettier.
- NestJS boots. `GET /health` is liveness and does not touch the database. `GET /health/ready` runs `SELECT 1` and returns 503 with a fixed body when the query throws. Verified 26 Sep 2026: liveness 200, readiness 200 against the local database.
- Configuration: Zod-validated, fails fast, typed `AppConfig` injected via DI, real env
  vars override `.env`. Verified: invalid `API_PORT` exits 1 before binding a port.
- Prisma installed, configured for v7, client generates successfully.
- `@devflow/api` and `@devflow/db` typecheck passed 4 Oct 2026. `@devflow/contracts`
  was not re-run this session.
- `POST /auth/register` and `POST /auth/login`. Register returns the user without
  `passwordHash`. Login, verified 4 Oct 2026, returns 201 with the same public fields
  and sets `access_token` and `refresh_token`. Unknown email and wrong password return
  401 `Invalid email or password`.

**Partially done**
- `User` migration `20260926061922_init_users` is applied. `PrismaService` is wired. `GET /health/ready` is implemented. Verified earlier: `$connect()` does not open a Postgres connection with the pg adapter; the readiness query does.
- `20260927111954_add_user_password_hash` and `20261002104809_add_refresh_token` are
  applied on local PostgreSQL and committed on `main` at `c64959a`.
- `refresh_tokens` matches the reuse-detection model (`token_hash`, `family_id`,
  nullable `revoked_at`). Login inserts a row. Happy-path rotation revokes the
  presented row and inserts a successor with the same `family_id`. Replaying an
  already-rotated token returns 401 and leaves the rest of the family alone.
  `AccessTokenGuard` calls `verifyAccessToken` for `GET /auth/me`.
- `docker-compose.yml` exists but has never been run.

**Missing entirely**
- ESLint runtime.
- Any test. Node's built-in `node:test` is the runner. Do not add Jest or Vitest.

### ⚠️ Known issues and unresolved items

1. **Milestone 2 auth is written, including refresh rotation.** `GET /auth/me` is
   guarded. `POST /auth/refresh` rotates, detects family reuse, and allows a
   10-second grace window.
   `GET /health/ready` still returns `{status:"ok"}` when `SELECT 1` succeeds. The
   readiness failure path was not exercised against a stopped Postgres. Milestone 1,
   including web typecheck in CI, is on `main` at `bdd866e`.

2. **Node 25.1.0 is unsupported by Prisma.** It has worked so far. If anything bizarre
   happens during migration, this is suspect number one. Recommend Node 24 LTS.

3. **Never install Prisma with `latest`.** The `prisma` dist-tag `latest` currently points
   at `8.0.0-rc.15` (a release candidate) while `@prisma/client` `latest` is `7.10.0`.
   Installing naively produces a **CLI/client major-version mismatch**. Both are pinned
   to exact `7.10.0`. Upgrade only deliberately, both together.

4. **`pnpm lint` will fail** — `packages/eslint-config/base.js` exists but ESLint,
   `typescript-eslint` and `eslint-config-prettier` are not installed, and no app has an
   `eslint.config.mjs`.

5. **Git is initialized and pushed.** Public repo: https://github.com/varundevgan/Devflow-AI
   Checked out branch on 8 Nov 2026 is `comments` at `e92e487`, the same
   commit as `origin/main`. `comments` has no upstream. `projects` is
   `196fb87` and tracks `origin/projects`. `.env` is gitignored.

6. **`node_modules` contains leftovers** from the accidental Prisma 8 RC install
   (`@alchemy.run/cloudflare-runtime` and similar, with paths deep enough to break
   recursive directory listing on Windows). Harmless but consider
   `rm -r node_modules; pnpm store prune; pnpm install`.

7. **Docker is required before milestone 6** (Redis) **and milestone 10** (pgvector,
   confirmed unavailable on this PostgreSQL install). Needs WSL2 + reboot.

8. **`docker-compose.yml` specifies `pgvector/pgvector:pg16`** while local PostgreSQL is
   18. Align them when Docker is adopted to avoid local/CI drift.

9. **The sandbox on this machine cannot enforce filesystem isolation**, so every shell
   command must be run with elevated permission and will prompt the user.

10. **Bare `pnpm` can resolve to the wrong binary.** PowerShell finds
    `C:\Users\varun\AppData\Local\Author Software\nvm\.nodejs\pnpm.exe` first. That stub
    prints `error: CommandNotFound`. The real CLI is `%APPDATA%\npm\pnpm.cmd`, version
    **10.33.2**. The saved user `PATH` was reordered on 30 Sep 2026 so
    `AppData\Roaming\npm` comes before the nvm directory. A terminal started before
    that change, including one inherited from an already-running Cursor, still has the
    old order. Refresh it with
    `$env:PATH = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`,
    or quit Cursor and open it again.

11. **PowerShell 5.1 strips double quotes** before they reach `curl.exe`, so
    `-d '{"name":"Ada"}'` arrives as `{name:Ada}` and Express returns 400
    `Expected property name or '}' in JSON at position 1`. Use `Invoke-RestMethod`, or
    `curl.exe --%` with `\"` around JSON strings. `Invoke-WebRequest` is still the wrong
    tool on Windows PowerShell 5.1.

12. **Transactional outbox is deferred.** Enqueue after the domain transaction
    commits. The gap where commit succeeds and `queue.add` never runs is accepted
    until a dropped job would hide a visible side effect (an activity row is the
    example). Do not build the outbox table or poller in the first queue slice.
    See section 2, "Transactional outbox — implement later".

---

## 5. Roadmap

### Completed

- **Milestone 0** — architecture, ADR, repository skeleton.
- **Milestone 1, increment 1** — NestJS boots, `GET /health`.
- **Milestone 1, increment 2** — validated configuration.
- **Milestone 1, increment 3** — Prisma, `User` model, first migration, `/health/ready`.
  `users` is migrated, `PrismaService` is wired, `GET /health/ready` runs `SELECT 1`.
- **Milestone 1, increment 4** — GitHub Actions CI. Run
  [36242606456](https://github.com/varundevgan/Devflow-AI/actions/runs/36242606456)
  on `a4a13d1` completed `success` for the `push` event. The job does not typecheck
  `@devflow/web`.
- **Milestone 1, increment 5** — Next.js shell. Committed in `aed5310`. Local `next dev`
  serves `GET /` 200.
- **Milestone 1, increment 6** — Typecheck `@devflow/web` in CI. Merged to `main` in
  `bdd866e` (pull request #1). The pull request run
  [36314107241](https://github.com/varundevgan/Devflow-AI/actions/runs/36314107241)
  succeeded, including `next typegen` and the web typecheck. `apps/web/next-env.d.ts`
  is gitignored.

### In progress

- **Milestone 2, authentication.** Register, login, both cookies, `GET /auth/me`,
  refresh rotation, family reuse detection, and the 10-second grace window are
  implemented. Do not put `organizationId` on the refresh-token table. Do not
  return either token in the JSON body. Rotation copies `familyId`. A new login
  generates a new one.
- **Milestone 3.** Organizations, membership, and the permission check are
  on `main` at `e92e487`. `POST /orgs` creates the organization and the
  creator's OWNER membership. The name is trimmed and capped at 100 characters.
  `GET /orgs/:orgId` requires membership (missing → 404) and
  `can(role, "read", "organization")`. `DELETE /orgs/:orgId` requires
  `can(role, "delete", "organization")` (owner only) and returns 204.
  A missing role or a missing `@RequirePermission` is a plain `Error` (500).
  A member who fails `can()` gets 403. `organizationId` stays off
  `refresh_tokens`. The isolation test passed locally on 26 October 2026.
  Do not rebuild this slice.
- **Milestone 4.** Project create, list, and get are on `main`.
  Create requires `OWNER`. List and get require `can(role, "read", "project")`,
  which is `VIEWER`. List filters `organizationId` from the guard and
  `deletedAt: null`, orders by `createdAt` desc, and takes 100. Get is
  `findFirst` on `id`, that `organizationId`, and `deletedAt: null`. A miss
  throws `NotFoundException("Not found")`. The `issues` table is migration
  `20261108022429_add_issues`, applied and committed. `number`
  has no default. `@@unique([projectId, number])` and
  `@@index([organizationId])` are in the migration. Both foreign keys
  cascade. Issue create is implemented in `apps/api/src/modules/issues/`
  and registered on `AppModule`. `can(role, "create", "issue")` is
  `DEVELOPER`, in the service and on `PermissionGuard`. The body is
  `title` only (trim, 1–200). `organizationId` comes from
  `OrgMemberGuard`. `projectId` comes from `@Param`. Inside
  `prisma.$transaction`, `updateManyAndReturn` increments
  `issueCounter` where `id`, that `organizationId`, and
  `deletedAt: null`, and the returned counter is the issue `number`.
  A miss throws `NotFoundException("Not found")`. Probed 8 Nov 2026
  against `localhost:4000`: numbers 1 then 2, project counter 2, a
  project id from another org returned 404 and left that project's
  counter at 0, a missing project returned 404, a blank title returned
  400, and a missing cookie returned 401. List returns numbers
  descending, take 100, and 200 `[]` for a live project with no issues.
  Get-one is `GET .../issues/:issueId`. The `where` requires `id`,
  `projectId`, `organizationId`, and a live project in that organization.
  An issue from another project in the same org is 404. Title update is
  `PATCH` with the same `where` and sets `title` only. A body field named
  `projectId` is ignored. Delete is `DELETE` with that `where`,
  `@HttpCode(HttpStatus.NO_CONTENT)` (204), and does not decrement
  `issueCounter`. `can()` minima: issue `create`, `update`, and `delete`
  are `DEVELOPER`; issue `read` is `VIEWER`. **Do not rebuild this slice.**
- **Milestone 5.** The `comments` table is migration
  `20261108153321_add_comments`, applied and committed. `body` is required
  text. `organizationId` and `issueId` cascade. `authorId` is optional
  `uuid`, `ON DELETE SET NULL`. `deletedAt` is nullable. Indexes on
  `organizationId` and `issueId`. Create, list, soft-delete, and author
  edit are implemented. Labels migration `20261111014730_add_labels`
  is applied. Label create and list are implemented. **Do not rewrite
  them.** Migration `20261115015526_issue_label_composite_fkey` is
  applied. Attach-label is implemented, typechecks, and was probed
  16 November 2026. Do not rewrite it. Listing the labels on one
  issue is implemented and was probed the same day. Detach-label is
  implemented: `DELETE .../issues/:issueId/labels/:labelId` returns
  204 when the issue exists in that project and organization,
  including when no join row matched. A missing issue is 404.
  `can(role, "remove", "label")` is `DEVELOPER`. Probed
  22 November 2026. Do not rewrite it.
  Section 10.

### Remaining

| # | Milestone | Portfolio-critical? |
| --- | --- | --- |
| 2 | Authentication: register, then login, refresh rotation, reuse detection | **Yes** |
| 3 | Organizations, membership, RBAC, **tenant isolation test suite** | **Yes — highest value** |
| 4 | Projects + issues, front to back (thin vertical slice) | **Yes** |
| 5 | Comments, labels, issue detail UI | Yes |
| 6 | BullMQ, worker process, activity feed, notifications | **Yes** |
| 7 | WebSockets | Yes |
| 8 | Documents module + realistic seed data | Enables 10 |
| 9 | LLM gateway + first structured-output feature | **Yes** |
| 10 | RAG: chunking, embeddings, pgvector, tenant-filtered retrieval | **Yes** |
| 11 | Tool registry, authorization, agent loop, citations | **Yes — the centerpiece** |
| 12 | Human approval workflow + audit integration | **Yes** |
| 13 | GitHub OAuth, webhooks, PR/commit mirroring | Yes |
| 14 | Incidents, deployments, the investigation demo | **Yes** |
| 15 | Evaluation harness, observability, hardening, docs polish | Yes |

**Sequencing rationale.** CI early because retrofitting a green pipeline is miserable.
Milestone 4 is a deliberate vertical slice, validating the whole stack while it is still
cheap to change. Tenant isolation tests land the moment organizations exist, because
auditing them into 200 existing queries later is far harder.

### Future / stretch, explicitly out of scope

Sprints · engineering analytics · MCP.

The schema stays compatible with all three — issues will carry a nullable `sprintId`, and
the tool registry is shaped so MCP becomes a transport adapter rather than a rewrite.
Analytics without months of real data is a chart of seeded noise.

---

## 6. Constraints the next agent must not violate

1. **Never let the AI bypass application authorization.** Tools call domain services with
   the user's own context. No service-role client. No "AI admin" permission. No arbitrary
   SQL exposed to a model, ever.
2. **Never trust a client-supplied organization ID.** It comes from the URL, is verified
   against `OrganizationMember` by a guard, and reaches services through the request
   context.
3. **Never store per-request state on a singleton service field.** Providers are
   singletons; every `await` is a yield point where another request can run. Request A
   sets `currentUserId`, awaits, request B overwrites it, request A resumes with B's
   identity — a cross-tenant data leak. Pass context explicitly as a parameter.
4. **A module queries only its own tables.** Cross-domain access goes through an exported
   service or an event.
5. **`@Global()` is for infrastructure only.** Config, logging, database. Never a domain
   module.
6. **No business logic in controllers, and none in queue processors.** Both coordinate;
   services decide.
7. **Enqueue after commit, never inside the transaction.**
8. **Every background job must be idempotent.**
9. **Every webhook must have its signature verified and its delivery ID deduplicated.**
10. **Never add a dependency without stating** what problem it solves, the alternatives,
    and why this one. Do not install two libraries that solve the same problem.
11. **Never pin to `latest` for compilers, runtimes or database tooling.** This project
    has already been bitten twice (TypeScript 7, Prisma 8 RC).
12. **Never silently change the database schema.** Explain entities, relationships,
    indexes, constraints and migration impact first. Use proper Prisma migrations.
13. **Do not introduce microservices, Kafka, Go, or GraphQL** without a concrete,
    demonstrated requirement.
14. **Do not modify unrelated files** or rewrite working code.
15. **Frontend checks are never security.**

---

## 7. The learning goal — read this twice

**The user is not asking you to build this project for him.** He is asking you to teach
him to build it. A finished repository he does not understand is a failure, even if every
test passes.

### Required workflow for every increment

```text
1. EXPLAIN     what we're building, why, the architecture, the data flow,
               which files are involved, any concept he may not know
2. TASK        give him a small, well-scoped implementation task —
               exact file, what it must accomplish, hints and constraints
3. HE WRITES   stop. do not write the solution.
4. REVIEW      inspect his code critically (section 8)
5. EXPLAIN     what is wrong and WHY — not just what to change
6. HINT        let him attempt the fix himself
7. SOLVE       behavior: only if he is genuinely stuck after attempting.
               craft: if the behavior is right and the code is below
               production quality, edit it and explain every change.
               The full rule is in [`AGENTS.md`](AGENTS.md), "Production pass".
8. VERIFY      run the build / typecheck / tests yourself. Investigate failures
               yourself. Explain them. Never hide an error.
9. SUMMARISE   what he implemented, what he learned, which decisions mattered,
               what he should be able to explain in an interview
10. PUSH?      when it is a good time to push, say so, and say whether the
               push stays on this branch or needs a new one. Do not commit
               or push unless he asks. The rule is in [`AGENTS.md`](AGENTS.md),
               "When to mention a push".
```

### Division of labour

**You may write (repetitive setup):** package and workspace config, tsconfig,
ESLint/Prettier, Docker Compose, NestJS bootstrap, empty module shells, generated Prisma
boilerplate, configuration plumbing, CI workflow files.

**He writes (meaningful logic):** controllers, services, authorization checks, Prisma
queries, transactions, event handling, BullMQ jobs, webhook processing, WebSocket flows,
AI tools, RAG logic, MCP integration, business rules.

### Additional expectations

- **Do not praise code because it works.** Review it critically. Working code with a
  concurrency bug or a missing tenant filter is not good code.
- **If he misunderstands an architectural concept, stop and correct it** before
  continuing. This has already happened twice and both corrections mattered more than the
  code did.
- **Ask him comprehension questions** after each increment, phrased the way an
  interviewer would ask. Correct wrong answers directly and completely.
- **Make him run the checks before submitting.** He has already handed over a schema with
  a typo that `prisma validate` would have caught instantly.

### Misconceptions already corrected — do not assume they are fully internalised

- `experimentalDecorators` (allows decorator syntax) vs `emitDecoratorMetadata` (emits
  constructor parameter types for DI). Removing the latter compiles fine and fails at
  runtime.
- Liveness vs readiness probes, and why a database check in a liveness probe turns a
  30-second blip into a multi-minute `CrashLoopBackOff` outage.
- Singleton providers and the concurrent-request state race.
- `@Global()` affects **visibility**, not instance count. He initially thought it created
  multiple instances.
- **Unguessable IDs are not access control** (IDOR). He initially believed UUIDs prevent
  users reaching each other's data.

---

## 8. Code review rules

Review every submission against all of these, in roughly this priority order:

1. **Tenant isolation** — is `organizationId` filtered, and does it come from verified
   request context rather than user input? Could this query ever return another org's row?
2. **Authorization** — is the check present, in the service (not only the controller),
   and does it use the shared `can()` / `MembershipService`?
3. **Security** — input validated at the boundary? secrets not logged or returned?
   errors not leaking internals? SQL parameterised?
4. **Correctness** — does it do what was asked, including edge cases and empty results?
5. **Concurrency** — per-request state on a singleton? read-then-write races? Does it need
   a transaction or a unique constraint instead of a check-then-insert?
6. **Transactions** — are multi-write operations atomic? Is anything enqueued *inside* a
   transaction?
7. **Module boundaries** — is it querying another module's tables? Is the dependency
   direction right (nothing depends on `AiModule`)?
8. **Error handling** — are errors differentiated (validation / auth / not-found /
   conflict / external / unexpected)? Anything swallowed? Any unhandled rejection?
9. **Architecture** — thin controller, focused service, no premature abstraction, follows
   patterns already established in this repo?
10. **Maintainability** — naming, function size, `any` usage, dead code, unexplained TODOs.
11. **Production concerns** — indexes for this query pattern? N+1? unbounded result set
    with no pagination? external call without a timeout? job not idempotent?

State clearly which category each problem falls into. Severity ordering matters: a
missing tenant filter is not the same class of problem as an awkward variable name.

---

## 9. Teaching style

- **Explain from fundamentals when the concept is new.** Do not assume knowledge of
  distributed systems, queues, event-driven design, vector search, OAuth or WebSockets.
- **Do not turn everything into a beginner tutorial either.** He is a working developer
  with two years of experience; he knows TypeScript, HTTP and SQL basics.
- **Use concrete examples over abstractions.** "Alice's request sets the field, awaits,
  Bob's request overwrites it, Alice resumes and reads Bob's ID" beats "mutable shared
  state is unsafe."
- **Use ASCII diagrams** for request flows, data flows and process boundaries.
- **Always give the tradeoff.** Every decision costs something; name it. "This is the
  standard approach" is not an explanation.
- **When he asks "why?", answer in five parts:** what problem it solves, how the mechanism
  works, what alternatives exist, why we chose this one, what we accept in return.
- **Verify library behaviour instead of asserting it.** This project runs on a toolchain
  where `latest` has been wrong twice. Probe it, read the installed package, fetch the
  docs — then state it. Say "I verified X" or "I am not certain about X", never guess
  confidently.

---

## 10. Instructions for the next agent — do this first

**Do not generate code in your first response.** Do this instead, in order:

1. **Read this file completely**, then [`docs/architecture.md`](docs/architecture.md) and
   [`docs/adr/0001-modular-monolith.md`](docs/adr/0001-modular-monolith.md).

2. **Verify the documented state against reality.** Do not trust section 4 — it goes stale.
   At minimum:

   ```powershell
   # toolchain
   node -v; pnpm -v; pnpm exec tsc --version

   # what actually exists
   Get-ChildItem -Recurse -File apps, packages, docs |
     Where-Object { $_.FullName -notmatch 'node_modules|dist' }

   # does it build?
   pnpm --filter @devflow/api typecheck
   pnpm --filter @devflow/db typecheck

   # database truth
   $env:PGPASSWORD="devflow"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U devflow -h localhost -d devflow `
     -c "\dt" -c "SELECT extname FROM pg_extension;"
   Remove-Item Env:\PGPASSWORD

   # has a migration ever run?
   Get-ChildItem packages/db/prisma/migrations
   ```

   Note: shell commands on this machine need elevated permission because the sandbox
   cannot enforce filesystem isolation.

3. **Report any discrepancy** between this document and what you find, and update this
   file. Treat the code as the source of truth.

4. **Identify the next increment.** Label create and list are done. Do
   not rewrite those routes. Migration
   `20261115015526_issue_label_composite_fkey` is applied. Verified
   15 November 2026 against Postgres: `issue_labels` foreign keys are
   `(issue_id, organization_id)` → `issues(id, organization_id)`,
   `(label_id, organization_id)` → `labels(id, organization_id)`, and
   `organization_id` → `organizations(id)`. Do not edit that migration.

   Attach-label is written. Do not rewrite it. `POST
   /orgs/:orgId/projects/:projectId/issues/:issueId/labels`. The body
   field is `labelId` only (`apply-label.schema.ts`, `z.uuid()`).
   `can()` has `label` `apply` at `DEVELOPER`. `IssueLabelsController`
   parses the body, then `LabelsService.applyLabel` calls
   `can(role, "apply", "label")`, `IssuesService.getIssue`, and
   `prisma.label.findFirst` on `id` and `organizationId` from the
   guard. A missing label is 404 `"Not found"`. `issueLabel.create`
   writes `issueId`, `labelId`, and that `organizationId`. `P2002` is
   409 `"This label is already attached to the issue"`. The labels
   module imports `IssuesModule` and does not query `issues`.
   `@devflow/api` typecheck passed 16 November 2026. The
   route was probed 16 November 2026 against `localhost:4000`.
   Happy path 201 with `issueId`, `labelId`, and the URL
   `organizationId`. Duplicate 409. A label from another
   organization 404 and left the join-row count unchanged. An
   issue from another project in the same org 404. No cookie 401.
   Viewer 403. `{}` and a non-uuid `labelId` 400. An unknown uuid
   404. Do not rewrite it. `GET` on that path returns the attached
   labels as `{ id, name }[]`, name ascending, take 100. The guard
   and the service both use `can(role, "read", "label")`. Probed
   16 November 2026: empty 200 `[]`, two labels in name order,
   viewer GET 200, viewer POST 403, other-project issue 404, no
   cookie 401, non-member 404. Do not rewrite it.

   Detach is written. Do not rewrite it. `DELETE
   /orgs/:orgId/projects/:projectId/issues/:issueId/labels/:labelId`.
   No body. `can()` has `label` `remove` at `DEVELOPER`. The guard
   and `LabelsService.detachLabel` both call
   `can(role, "remove", "label")`. The service calls
   `IssuesService.getIssue`, then `issueLabel.deleteMany` where
   `issueId`, `labelId`, and `organizationId` come from the guard
   and the path. A missing join row is still 204. The `labels`
   row is left in place. A missing issue is 404 from `getIssue`.
   `@devflow/api` typecheck passed 22 November 2026. Probed the
   same day: an unattached label returned 204 and left `alpha` in
   place, deleting `alpha` returned 204 and the list was `[]`,
   repeating that delete returned 204, and an unknown issue id
   returned 404. `alpha` was attached again afterward. Do not
   rewrite it.

   Rename is written. Do not rewrite it. `PATCH
   /orgs/:orgId/labels/:labelId`. The body is `name` only, parsed
   with `createLabelSchema`. `labelId` is the path parameter.
   `can()` has `label` `update` at `DEVELOPER`. The guard and
   `LabelsService.updateLabel` both call `can(role, "update", "label")`.
   `label.updateManyAndReturn` filters `id` and `organizationId`
   from the guard. An empty result is 404 `"Not found"`. `P2002`
   is 409 `"A label with this name already exists in this organization"`.
   The updated row is returned. `@devflow/api` typecheck passed
   21 November 2026. It has not been probed against a running API.
   Delete-label is written. Do not rewrite it. `DELETE
   /orgs/:orgId/labels/:labelId`. No body. `can()` has `label`
   `delete` at `ADMIN`. The guard and `LabelsService.deleteLabel`
   both call `can(role, "delete", "label")`. `label.deleteMany`
   filters `id` and `organizationId` from the guard. `count === 0`
   is 404 `"Not found"`. Success is 204 with an empty body.
   `IssueLabel.label` is `onDelete: Cascade`, so the join rows
   go and the issues stay. `@devflow/api` typecheck passed
   21 November 2026. It has not been probed.

   CORS is written. Do not rewrite it. `CORS_ORIGIN` is required and
   must be an origin (`new URL(value).origin === value`).
   `AppConfig.corsOrigin` is that value. `main.ts` calls
   `enableCors({ origin, credentials: true })`. Probed 21 November
   2026: preflight and `GET /health` with
   `Origin: http://localhost:3000` returned that origin and
   `Access-Control-Allow-Credentials: true`. `Origin: http://evil.example`
   still got `Access-Control-Allow-Origin: http://localhost:3000`.
   `apps/web/next.config.ts` loads the root `.env`. Verified 21 November
   2026: importing it from `apps/web` set `NEXT_PUBLIC_API_URL` to
   `http://localhost:4000`, and `@devflow/web` typecheck passed.
   `/login` is written. Do not rewrite it. The page posts
   `{ email, password }` to `/auth/login` with `credentials: "include"`,
   shows `name` and `email` on 201, then `GET /auth/me`. Probed
   21 November 2026 in the browser: a short password showed the 400
   field message, an unknown user showed `Invalid email or password`,
   and a real login showed the name plus `Session cookie stored`.
   The home page still does not call the API. The issue page is
   written. Do not rewrite the issue GET. It also GETs
   `.../issues/:issueId/comments` after the issue is ready and
   renders that outcome under the heading. Probed 22 November 2026
   in the browser: no cookie showed the login link, `#1 Shows two
   comments` listed `Oldest comment` then `Newer comment`, `#2 Shows
   no comments` showed `No comments`, and a missing issue id showed
   `Not found`. The page also POSTs `{ body }` to that comments URL
   when the list is ready. Probed 22 November 2026: a blank submit
   showed `Enter a comment` and left the list in place; `#2` gained
   `Posted from the issue page` and cleared the textarea; `#1` showed
   `Third comment` after the two existing rows, including after a
   reload. Do not rewrite that form. Each comment has Delete.
   `DELETE .../comments/:commentId` has no body. On 204 the page
   drops that id and does not GET again. A repeat delete by the
   author is also 204. A comment id that is not on the issue is
   404, and the page leaves the row. Someone else's comment is
   403. Probed 24 November 2026: first and second delete of a new
   comment were 204 with an empty body, an unknown comment id was
   404, and an unknown issue id was 404. Do not rewrite
   `CommentsService.deleteComment`. The page can also edit a
   comment. `PATCH .../comments/:commentId` with `{ body }`. On
   200 the page replaces that comment from the response and does
   not GET again. A blank body shows `Enter a comment` and does
   not call the API. Probed 24 November 2026. Do not rewrite
   `CommentsService.updateComment`. The organization
   labels page is `apps/web/src/app/orgs/[orgId]/labels/page.tsx`.
   It GETs `/orgs/:orgId/labels` and POSTs `{ name }`. On 201 it
   inserts the returned label by name and does not GET again. A
   blank name shows `Enter a label name`. A duplicate shows the
   409 message. Probed 24 November 2026, then the probe label was
   deleted. Do not rewrite `LabelsService.createLabel`. Title edit
   is written on the issue page. Branch `issue-title-edit` is
   checked out at `a440cc3` (same commit as `main`; pull request #10
   is merged). The heading shows
   the saved title. The field PATCHes `{ title }` on that issue path.
   On 200, `readIssue` replaces `state.issue` and the draft. There
   is no follow-up GET. Whitespace shows `Enter a title` and does
   not call the API. A failure leaves the saved heading in place.
   The in-flight controller is the only one that may clear
   `titleLock`. Probed 25 November 2026, then the title was restored
   to `Original title`. `@devflow/web` typecheck passed. Do not
   rewrite that form or `IssuesService.updateIssue`. Pull request #11
   is merged as `6f6b009`. Pull request #12 is merged to `main` at
   `960a723`. The worker slice is on `worker-issue-created`.
   `bullmq` `6.7.10` is installed. `createIssue` enqueues
   `issue.created` after the transaction, with `jobId` set to the
   issue id. A Redis failure is logged and the issue is still
   returned. `ioredis` `6.1.0` is installed. `QueueService` constructs
   that client and passes the instance as `connection`, because pnpm
   does not let BullMQ `require('ioredis')` from its own folder.
   `@devflow/api` typecheck passed 28 November 2026. The first probe
   (`Probe one`, `Probe two`) returned 201 and left Redis empty:
   BullMQ could not load `ioredis`. After the client change,
   `Probe after ioredis` returned 201 and the job hash was
   `name` `issue.created` with that issue id and organization id.
   The Redis-down create was probed 28 November 2026. With
   `devflow-redis` stopped, create logged `Failed to enqueue
   issue.created` (`ECONNREFUSED` on port 6379) and committed
   `Redis down probe` (`01a221f9-789b-75e8-9e1a-c988c31348f5`).
   After `docker start`, `wait` contained only
   `01a221d6-db90-70f9-9c1c-1a55820935f4`. `QueueService` sets
   `maxRetriesPerRequest` to `1`. A second down probe the same
   day returned 201 in 1.64 seconds for `Redis down probe retry 1`
   (`01a2223c-331c-77b2-b91d-a67e34a9a8fd`). The log was
   `MaxRetriesPerRequestError` with limit `1`, and `wait` stayed
   the older job. On 29 November 2026 `LRANGE bull:domain-events:wait 0 -1`
   was still only that id. `@devflow/worker` has
   `src/domain-events.worker.ts` and `src/main.ts`. The handler
   logs `issue.created` and throws on a bad payload or any other
   job name. `main.ts` loads `REDIS_URL` and starts the worker.
   Do not import `@devflow/worker` from `apps/api`.
   `@devflow/worker` typecheck passed 29 November 2026. The
   process was started the same day and completed
   `01a221d6-db90-70f9-9c1c-1a55820935f4`. The log was
   `issue.created` with that issue id and organization
   `01a221d6-da7c-713c-a991-bf946f243cbc`. `wait` was empty and
   that id was in `completed`.
   Do not build the transactional outbox in this slice. It is deferred
   until a dropped job would hide a visible side effect. See section 2.
   Do not rewrite `IssuesService.updateIssue`. The issue page also GETs
   `.../issues/:issueId/labels` after the issue is ready and renders
   the names above the comments. Probed 22 November 2026: `alpha`
   then `zeta`, and `No labels` on an issue with none. Do not rewrite
   that list. The page also GETs `/orgs/:orgId/labels` and POSTs
   `{ labelId }` to the issue labels URL. On 201 the page inserts
   that label, sorted by name, and does not GET the list again.
   The 201 body is the join row, so the name comes from the
   organization label already loaded. Each attached label has
   Remove. `DELETE .../labels/:labelId` with no body. On 204 the
   page drops that id and does not GET again. A second click does
   not abort the write already sent. Probed 22 November 2026.
   Do not rewrite that control.

   On 25 Oct 2026, `node --experimental-strip-types` loaded `app.module.ts` and
   failed on `@Module`. Node strips types and does not understand Nest
   decorators, so the test must not import the app. It calls a running API
   with `fetch`. `Headers.prototype.getSetCookie` exists on Node 25.1.0.

   **The isolation test is already written. Do not rewrite it.** It lives
   at `apps/api/test/organization-isolation.test.ts`. Run it against a
   started API: `pnpm --filter @devflow/api dev`, then
   `node --test apps/api/test/organization-isolation.test.ts`.
   Nest compiles with `tsconfig.build.json` (`rootDir` `src` only).
   `tsconfig.json` typechecks `src` and `test` with `rootDir` `.`.
   Do not put the test back under `rootDir` `src`: that is TS6059 and
   `nest start` will not boot. Do not set `"type": "module"` on
   `@devflow/api` to silence the module-type warning. The API emits
   CommonJS.

   The test registers two users. Each email contains `randomUUID()` so a second
   run does not 409. Passwords are at least 8 characters. Each user logs in.
   `fetch` does not store cookies. Keep Alice's `getSetCookie()` value and
   Bob's in two different variables, and send each back on the `Cookie` header.
   Alice creates an organization. Bob's GET and Bob's DELETE of that id both
   return 404. Alice's GET of the same id returns 200, and her DELETE returns
   204. Assert the status codes. Bob must not get 403.

   The test uses the dev database. Alice's DELETE removes the organization.
   The two user rows stay. A separate test database waits until this suite has
   more than one file. That test has been submitted and passed. Bob's 404 is
   the missing-membership result. A member who fails `can()` still gets 403.

5. **Explain that increment to the user** using the section 7 workflow — what, why,
   architecture, files, concepts — and then **give him a small task and stop.**

6. **Do not** run migrations, install dependencies beyond what the increment needs, or
   write application logic on his behalf.

### Useful commands

```powershell
pnpm install
pnpm --filter @devflow/api dev          # watch mode
pnpm --filter @devflow/api build
pnpm --filter @devflow/api typecheck
pnpm --filter @devflow/db generate      # regenerate Prisma client
pnpm --filter @devflow/db validate      # validate schema
pnpm --filter @devflow/db migrate       # migrate dev (init_users already exists)
node apps/api/dist/main.js              # start built API
Invoke-RestMethod http://localhost:4000/health
```

Use `Invoke-RestMethod` or `curl.exe`, **not** `Invoke-WebRequest` — Windows PowerShell
5.1 routes it through Internet Explorer's parser and it fails in non-interactive shells.
