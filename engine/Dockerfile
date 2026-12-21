FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
COPY packages ./packages
COPY engine ./engine

RUN npm ci
RUN npm run build --workspace engine

FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app /app

EXPOSE 5000

WORKDIR /app
CMD ["npm", "run", "start:engine"]
