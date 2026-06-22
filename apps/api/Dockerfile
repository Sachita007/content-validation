FROM node:24-alpine AS deps
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/logger/package.json packages/logger/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY packages/queue/package.json packages/queue/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm run db:generate && pnpm --filter @media/shared run build && pnpm --filter @media/logger run build && pnpm --filter @media/storage run build && pnpm --filter @media/queue run build && pnpm --filter @media/database run build && pnpm --filter @media/api run build && rm -rf node_modules/.prisma && cp -R node_modules/.pnpm/@prisma+client@*/node_modules/.prisma node_modules/.prisma

FROM node:24-alpine AS runner
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/logger/package.json packages/logger/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY packages/queue/package.json packages/queue/package.json
RUN pnpm install --prod --frozen-lockfile
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY prisma.config.ts prisma.config.ts
COPY prisma/schema.prisma prisma/schema.prisma
COPY prisma/migrations prisma/migrations
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/database/dist packages/database/dist
COPY --from=build /app/packages/logger/dist packages/logger/dist
COPY --from=build /app/packages/storage/dist packages/storage/dist
COPY --from=build /app/packages/queue/dist packages/queue/dist
EXPOSE 4000
CMD ["pnpm", "--filter", "@media/api", "start"]
