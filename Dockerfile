# Production image for apps/server. Build from the repository root:
#   docker build -t backline-server .
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app
# Workspace manifests only, so dependency layers cache across source changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY packages/protocol/package.json packages/protocol/
COPY packages/server-sdk/package.json packages/server-sdk/
COPY packages/client-sdk/package.json packages/client-sdk/

FROM base AS build
RUN pnpm install --frozen-lockfile --filter "@backline/server-app..."
COPY tsconfig.base.json ./
COPY packages/protocol packages/protocol
COPY packages/server-sdk packages/server-sdk
COPY apps/server apps/server
RUN pnpm --filter "@backline/server-app..." build

FROM base AS runtime
ENV NODE_ENV=production
RUN pnpm install --frozen-lockfile --prod --filter "@backline/server-app..." \
  && rm -rf /pnpm/store
COPY --from=build /app/packages/protocol/dist packages/protocol/dist
COPY --from=build /app/packages/server-sdk/dist packages/server-sdk/dist
COPY --from=build /app/apps/server/dist apps/server/dist
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/health" >/dev/null || exit 1
CMD ["node", "apps/server/dist/index.js"]
