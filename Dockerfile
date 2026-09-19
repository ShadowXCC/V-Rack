# syntax=docker/dockerfile:1

# V-Rack ships as a single container with one volume. No database server, no
# cache, no object store — the whole application state is a SQLite file and a
# directory of images under /data.

# Alpine is safe here because both native dependencies publish musl prebuilds:
# better-sqlite3 carries linuxmusl-x64 and linuxmusl-arm64 inside the package,
# and sharp resolves a musl build for the platform. Nothing is compiled.
FROM node:24-alpine AS base
RUN apk add --no-cache libstdc++
WORKDIR /app


# ---------------------------------------------------------------------------
# Dependencies
# ---------------------------------------------------------------------------
FROM base AS deps

# better-sqlite3 ships musl prebuilds, but it also ships a binding.gyp and
# declares no install script — and npm's default behaviour for that combination
# is to run `node-gyp rebuild` regardless. The toolchain is therefore needed to
# install it, even though the compiled result is thrown away in favour of the
# prebuild at require time. It lives in this stage only; the runtime image below
# copies node_modules and never sees a compiler.
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Next collects a minimal server bundle under .next/standalone.
ENV NEXT_TELEMETRY_DISABLED=1 \
    BUILD_STANDALONE=true
RUN npm run build


# ---------------------------------------------------------------------------
# Runtime
# ---------------------------------------------------------------------------
FROM base AS runner

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/data

RUN addgroup --system --gid 1001 vrack \
 && adduser --system --uid 1001 --ingroup vrack vrack

COPY --from=builder /app/public ./public
COPY --from=builder --chown=vrack:vrack /app/.next/standalone ./
COPY --from=builder --chown=vrack:vrack /app/.next/static ./.next/static

# Migrations are read from disk at startup, so they have to travel with the
# server rather than being bundled into it. The catalogue is read the same way.
COPY --from=builder --chown=vrack:vrack /app/db/migrations ./db/migrations
COPY --from=builder --chown=vrack:vrack /app/catalog ./catalog

# The volume holds vrack.db, the uploads and the generated session secret.
RUN mkdir -p /data && chown -R vrack:vrack /data
VOLUME ["/data"]

USER vrack
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/public/lab').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
