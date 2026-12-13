# syntax=docker/dockerfile:1
# Hinweis: Noch nicht getestet, auf dem Entwicklungsrechner ist kein Docker installiert.
FROM node:24-bookworm-slim AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/

FROM base AS build
RUN pnpm install --frozen-lockfile
# Git nur im Bau-Schritt: Tag und Commit werden in die Anwendung geschrieben.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/*
COPY . .
RUN pnpm build

FROM base AS deps
RUN pnpm install --frozen-lockfile --prod --filter "@bauplaner/server..."
COPY packages/core/src packages/core/src

FROM node:24-bookworm-slim
# Chromium und Schriften für den PDF-Export.
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-dejavu fonts-liberation \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    BAUPLANER_CHROMIUM=/usr/bin/chromium \
    TZ=Europe/Berlin \
    BAUPLANER_HOST=0.0.0.0 \
    BAUPLANER_DATA_DIR=/data
COPY --from=deps /app ./
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/server/dist/main.js"]
