# AI-Powered Media Processing Microservice

Production-grade image upload and asynchronous AI processing system.

## Current status

Phase 9 web application UI complete.

Implemented foundation pieces:

- pnpm workspace monorepo
- API, worker, web, shared, logger, storage, queue, and database package folders
- TypeScript base config
- ESLint config
- Docker Compose service skeleton
- Dockerfiles for API, worker, and web
- Shared job/status/upload types
- Prisma schema and initial PostgreSQL migration
- Shared `@media/database` Prisma client helper
- Shared `@media/storage` S3-compatible object storage wrapper
- Shared `@media/queue` BullMQ image-processing queue wrapper
- Environment variable example
- Express API app structure
- Signup, login, refresh, logout, and current-user auth endpoints
- bcrypt password hashing
- short-lived JWT access token support
- HttpOnly refresh cookie support
- Prisma-backed refresh token storage
- auth middleware for protected API routes
- Pino-backed structured JSON logger package
- protected image upload endpoint
- server-side upload validation for file size, extension, MIME type, and file signature
- media file metadata persistence
- processing job creation during upload
- BullMQ enqueueing with `{ jobId }` payload
- queued job state persistence
- worker BullMQ consumer for `process-image` jobs
- Prisma-backed worker job repository and attempt tracking
- S3 object byte downloads for processing
- Hugging Face caption and Google Vision label/safety provider clients
- processing result persistence with flagged category detection
- completed, flagged, and failed job notifications
- protected job list, detail, result, source-file URL, and retry endpoints
- protected per-job Server-Sent Events update stream
- Tailwind/shadcn-style React web app for auth, upload, job review, retries, and live updates

Excalidraw diagrams and production domain/TLS routing will be added in later phases.

## Repository layout

```txt
apps/
  api/       Express API service scaffold
  worker/    BullMQ image processing worker
  web/       React web app scaffold

packages/
  database/  Prisma client helper
  logger/    Pino-backed structured logger
  queue/     BullMQ queue wrapper
  storage/   S3-compatible object storage wrapper
  shared/    Shared types/constants
```

## Development commands

```sh
pnpm install
pnpm run db:generate
pnpm run db:migrate
pnpm run db:deploy
pnpm run typecheck
pnpm run lint
pnpm test
pnpm run build
```

Run individual services:

```sh
pnpm run dev:api
pnpm run dev:worker
pnpm run dev:web
```

API documentation is served by the API service at `/api/docs`; the raw OpenAPI document is available at `/api/openapi.json`.

## Deployment

AWS k3s deployment and CI/CD setup are documented in [`docs/deployment-aws-k3s.md`](docs/deployment-aws-k3s.md).

## Local environment

Copy `.env.example` to `.env` before running services that need infrastructure credentials.

```sh
cp .env.example .env
```

Docker Compose host ports can be overridden with `API_HOST_PORT`, `WEB_HOST_PORT`, `POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`, `MINIO_API_HOST_PORT`, and `MINIO_CONSOLE_HOST_PORT` when the default local ports are already in use.

The worker uses Hugging Face Router chat completions for image captioning by default, with `zai-org/GLM-4.6V-Flash:zai-org` as the caption model. Override `HUGGINGFACE_CAPTION_MODEL`, `HUGGINGFACE_CAPTION_ENDPOINT`, or `HUGGINGFACE_CAPTION_PROMPT` only when the target model is available through Hugging Face Inference Providers.

## Authentication API

Implemented endpoints:

```txt
POST /api/auth/signup
POST /api/auth/login
POST /api/auth/refresh
POST /api/auth/logout
GET  /api/auth/me
```

`/api/auth/me` requires an `Authorization: Bearer <access-token>` header. Refresh/logout use the HttpOnly refresh cookie.

## Media upload API

Implemented endpoint:

```txt
POST /api/media/upload
```

The endpoint requires `Authorization: Bearer <access-token>` and a multipart `file` field.

Current behavior:

- validates JPG/JPEG, PNG, and WEBP uploads
- rejects files larger than 5MB
- checks extension, declared MIME type, and file signature
- uploads bytes to private S3-compatible object storage
- stores media metadata in PostgreSQL
- creates a processing job
- enqueues `{ jobId }` into the `image-processing` BullMQ queue
- marks the job as `queued`
- returns `202 Accepted` with the `jobId`

The worker consumes queued jobs, downloads the stored image bytes, runs caption/label/safety providers, stores results, records attempts, and emits completion/flag/failure notifications.

## Job API

Implemented endpoints:

```txt
GET  /api/jobs
GET  /api/jobs/:jobId
GET  /api/jobs/:jobId/result
GET  /api/jobs/:jobId/file
GET  /api/jobs/:jobId/events
POST /api/jobs/:jobId/retry
```

All job endpoints require `Authorization: Bearer <access-token>`.

Current behavior:

- lists only the authenticated user's jobs
- returns job detail with normalized result data when available
- returns signed read URLs for the original private object
- retries failed jobs by resetting their state and enqueueing a new BullMQ job
- rejects retry requests for jobs that are not failed
- streams per-job updates over Server-Sent Events
- polls PostgreSQL for durable state changes and emits heartbeat comments while open
- closes the stream when a job reaches `completed` or `failed`

## Web application

Implemented screens:

- sign in and account creation
- authenticated media upload
- processing job ledger
- job detail/result review
- signed source-image access
- failed-job retry
- live job updates through authenticated fetch-backed SSE streaming

The web app uses Tailwind CSS with local shadcn-style primitives for buttons, cards, badges, and inputs. The default API base path is `/api`; set `VITE_API_BASE_URL` for local development without same-origin routing.

## Structured logging

The API and worker use `@media/logger`, backed by Pino, for structured JSON logs.

Current fields include:

- `timestamp`
- `level`
- `service`
- `event`
- request/error context when available

Logs are written to stdout/stderr and are ready for future collection with Loki/Grafana. Keep high-cardinality values such as `userId` and `jobId` in the JSON body, not as Loki labels.
