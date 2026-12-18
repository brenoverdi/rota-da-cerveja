FROM node:24-bookworm-slim AS node-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS api-packages
WORKDIR /app/apps/api
ARG TARGETARCH
COPY apps/api/package*.json ./
# Extract locked packages at native speed while selecting the target's optional binaries.
RUN case "$TARGETARCH" in amd64) arch=x64 ;; arm64) arch=arm64 ;; *) exit 1 ;; esac \
    && npm ci --ignore-scripts --os=linux --libc=glibc --cpu="$arch" --no-audit --no-fund \
    && test -x "node_modules/@esbuild/linux-$arch/bin/esbuild"

FROM node-base AS api-deps
WORKDIR /app/apps/api
ENV PUPPETEER_SKIP_DOWNLOAD=true
COPY --from=api-packages /app/apps/api ./
COPY apps/api/prisma ./prisma
RUN PRISMA_SKIP_POSTINSTALL_GENERATE=true npm rebuild --foreground-scripts --no-audit --no-fund
RUN npm run prisma:generate

# TypeScript emits portable JavaScript. Keep the generated types from the target.
FROM api-packages AS api-build
COPY --from=api-deps /app/apps/api/node_modules/.prisma ./node_modules/.prisma
COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src
RUN npm run build

FROM api-deps AS api-runtime-deps
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node-base AS browser-base
WORKDIR /app/apps/api
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium \
    && rm -rf /var/lib/apt/lists/*

FROM browser-base AS api
ENV NODE_ENV=production ROTA_CHROMIUM_EXECUTABLE=/usr/bin/chromium
COPY --from=api-runtime-deps /app/apps/api/package.json ./
COPY --from=api-runtime-deps /app/apps/api/node_modules ./node_modules
COPY --from=api-runtime-deps /app/apps/api/prisma ./prisma
COPY --from=api-build /app/apps/api/dist ./dist
RUN install -d -o node -g node /var/lib/rota/catalog
USER node
EXPOSE 3001
CMD ["node", "dist/server.js"]

FROM browser-base AS collector
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright NODE_ENV=production
COPY --from=api-deps /app/apps/api/ ./
# Debian Chromium supplies the system libraries. Playwright still installs its matching browser.
RUN ./node_modules/.bin/playwright install --only-shell chromium
COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src
WORKDIR /app
COPY apps/web/dev ./apps/web/dev
COPY apps/web/src/data/catalog-ratings.mjs apps/web/src/data/catalog-untappd-ratings.json ./apps/web/src/data/
RUN install -d -o node -g node /var/lib/rota/catalog
USER node

# Static web assets can be built on the machine running BuildKit.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS web-build
WORKDIR /app/apps/web
COPY apps/web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY apps/web/ ./
RUN npm run build

FROM caddy:2.10-alpine AS web
COPY --from=web-build /app/apps/web/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
