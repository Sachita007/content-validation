# AI-Powered Media Processing Microservice

Production-grade image upload and asynchronous AI processing system.

## Current status

Phase 5 queue-backed job creation complete.

Implemented foundation pieces:

- npm workspace monorepo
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

Worker pipeline, job list/detail endpoints, retry endpoint, frontend screens, OpenAPI spec, and Excalidraw diagrams will be added in later phases.

## Repository layout

```txt
apps/
  api/       Express API service scaffold
  worker/    BullMQ worker service scaffold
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
npm install
npm run db:generate
npm run db:migrate
npm run db:deploy
npm run typecheck
npm run lint
npm test
npm run build
```

Run individual services:

```sh
npm run dev:api
npm run dev:worker
npm run dev:web
```

## Local environment

Copy `.env.example` to `.env` before running services that need infrastructure credentials.

```sh
cp .env.example .env
```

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

The worker does not process queued jobs yet. Worker processing is the next phase.

## Structured logging

The API uses `@media/logger`, backed by Pino, for structured JSON logs.

Current fields include:

- `timestamp`
- `level`
- `service`
- `event`
- request/error context when available

Logs are written to stdout/stderr and are ready for future collection with Loki/Grafana. Keep high-cardinality values such as `userId` and future `jobId` in the JSON body, not as Loki labels.
