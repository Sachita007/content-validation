# AI-Powered Media Processing Microservice

Production-grade image upload and asynchronous AI processing system.

## Current status

Phase 1 foundation scaffold only.

Implemented foundation pieces:

- npm workspace monorepo
- API, worker, web, and shared package folders
- TypeScript base config
- ESLint config
- Docker Compose service skeleton
- Dockerfiles for API, worker, and web
- Shared job/status/upload types
- Environment variable example

Application features, database schema, API routes, worker pipeline, frontend screens, OpenAPI spec, and Excalidraw diagrams will be added in later phases.

## Repository layout

```txt
apps/
  api/       Express API service scaffold
  worker/    BullMQ worker service scaffold
  web/       React web app scaffold

packages/
  shared/    Shared types/constants
```

## Development commands

```sh
npm install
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
