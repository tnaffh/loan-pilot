# syntax=docker/dockerfile:1
# Build context is the monorepo root (see deploy/docker-compose.yml).

FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
# Corepack fetches pnpm on first use and, from 0.31, asks for confirmation first.
# It skips that prompt when CI=true, so builds pass and only the runtime hangs.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# --- Build: NEXT_PUBLIC_* must be present at build time (inlined into the bundle) ---
FROM base AS build
# The API as the BROWSER reaches it. There is no per-site URL to bake in: one image
# serves every lender, and each request's Host decides whose site it is.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile --filter @loan-pilot/web...
RUN pnpm --filter @loan-pilot/domain build \
  && pnpm --filter @loan-pilot/web build

# --- Runner: minimal Next.js standalone server ---
FROM base AS runner
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
# Runtime, server-side only (set in docker-compose): how this container reaches the API
# to ask which lender a host belongs to. Falls back to NEXT_PUBLIC_API_URL when unset.
# ENV API_INTERNAL_URL=http://api:4000/api
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
