FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
COPY packages ./packages
COPY engine ./engine

RUN npm ci
# Explicit aliases ensure esbuild inlines @stash/* on Linux (where --packages=external would otherwise leave them as raw .ts imports).
RUN cd engine && npx esbuild src/server.ts src/vaults/extract-worker.ts src/vaults/worker.ts \
  --bundle --platform=node --format=esm --packages=external \
  --alias:@stash/card-spec=../packages/card-spec/src/index.ts \
  --alias:@stash/card-core=../packages/card-core/src/index.ts \
  --alias:@stash/meeting-spec=../packages/meeting-spec/src/index.ts \
  --outbase=src --outdir=dist \
  && ! grep -qE 'from ["'\'']@stash/' dist/server.js dist/vaults/worker.js dist/vaults/extract-worker.js

FROM node:20-slim AS runner

ARG GIT_SHA=dev
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000
ENV ORUMI_RELEASE=${GIT_SHA}

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app /app

EXPOSE 5000

WORKDIR /app
CMD ["npm", "run", "start:engine"]
