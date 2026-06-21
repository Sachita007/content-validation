FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/logger/package.json packages/logger/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY packages/queue/package.json packages/queue/package.json
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run db:generate && npm run build -w @media/shared && npm run build -w @media/logger && npm run build -w @media/storage && npm run build -w @media/queue && npm run build -w @media/database && npm run build -w @media/worker

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/worker/package.json apps/worker/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/logger/package.json packages/logger/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY packages/queue/package.json packages/queue/package.json
RUN npm ci --omit=dev --workspaces --include-workspace-root=false
COPY --from=build /app/apps/worker/dist apps/worker/dist
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/database/dist packages/database/dist
COPY --from=build /app/packages/logger/dist packages/logger/dist
COPY --from=build /app/packages/storage/dist packages/storage/dist
COPY --from=build /app/packages/queue/dist packages/queue/dist
CMD ["npm", "run", "start", "-w", "@media/worker"]
