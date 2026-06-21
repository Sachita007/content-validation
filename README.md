# AI-Powered Media Processing Microservice

Production-grade image upload and asynchronous AI processing system.

## Current status

Phase 3 authentication foundation complete.

Implemented foundation pieces:

- npm workspace monorepo
- API, worker, web, shared, logger, and database package folders
- TypeScript base config
- ESLint config
- Docker Compose service skeleton
- Dockerfiles for API, worker, and web
- Shared job/status/upload types
- Prisma schema and initial PostgreSQL migration
- Shared `@media/database` Prisma client helper
- Environment variable example
- Express API app structure
- Signup, login, refresh, logout, and current-user auth endpoints
- bcrypt password hashing
- short-lived JWT access token support
- HttpOnly refresh cookie support
- Prisma-backed refresh token storage
- auth middleware for protected API routes
- Pino-backed structured JSON logger package

Upload routes, job routes, queue integration, worker pipeline, frontend screens, OpenAPI spec, and Excalidraw diagrams will be added in later phases.

## Repository layout

```txt
apps/
  api/       Express API service scaffold
  worker/    BullMQ worker service scaffold
  web/       React web app scaffold

packages/
  database/  Prisma client helper
  logger/    Pino-backed structured logger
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

## Structured logging

The API uses `@media/logger`, backed by Pino, for structured JSON logs.

Current fields include:

- `timestamp`
- `level`
- `service`
- `event`
- request/error context when available

Logs are written to stdout/stderr and are ready for future collection with Loki/Grafana. Keep high-cardinality values such as `userId` and future `jobId` in the JSON body, not as Loki labels.
