# The Slate web app (Next.js). The renderer has its own image in renderer/.
# docker-compose.yml at the repo root runs both on one machine.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN useradd --create-home --uid 1001 slate \
    && mkdir -p /data && chown slate:slate /data
COPY --from=build --chown=slate:slate /app/.next/standalone ./
COPY --from=build --chown=slate:slate /app/.next/static ./.next/static
# Standalone output does not include public/ (the landing page's example video and poster).
COPY --from=build --chown=slate:slate /app/public ./public
COPY --from=build --chown=slate:slate /app/scripts/backup.mjs ./scripts/backup.mjs
# Lessons, traces and slate.db (accounts, sharing, practice) live here; docker-compose mounts a volume.
ENV DATA_DIR=/data
VOLUME ["/data"]
USER slate
EXPOSE 3000
CMD ["node", "server.js"]
