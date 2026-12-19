FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
COPY packages ./packages
COPY engine ./engine

RUN npm ci
RUN npm --prefix packages/card-spec run build || true
RUN npm --prefix packages/card-core run build || true
RUN npm --prefix packages/card-canvas run build || true
RUN npm --prefix packages/card-react run build || true
# Bundle workspace packages; --packages=external leaves @stash/* as .ts on Linux.
RUN npm --prefix engine exec -- esbuild src/server.ts src/vaults/extract-worker.ts src/vaults/worker.ts --bundle --platform=node --format=esm --outbase=src --outdir=dist

FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app /app

EXPOSE 5000

WORKDIR /app
CMD ["npm", "run", "start:engine"]
