# Orumi engine on AWS Lightsail

Budget target: **~$10–12/mo** single VM (2 vCPU / 2 GB), always-on, Docker + Caddy TLS.

## Architecture

- **Lightsail instance** `orumi-engine` (Ubuntu 22.04)
- **Docker Compose**: Node engine + Caddy (HTTPS + WebSocket reverse proxy)
- **ECR image** `585335547576.dkr.ecr.us-east-1.amazonaws.com/orumi-engine:latest` (optional; can build on-box from GitHub)

## DNS

Add at your `orumi.live` DNS host (often Vercel or registrar):

| Name | Type | Value |
|------|------|--------|
| `api` | `A` | Lightsail static IPv4 (`orumi-engine-ip`) |

IPv6-only bundles cannot use a normal `A` record; use bundle `small_3_0` ($12) or attach static IP.

## First deploy (operator)

1. Export **Render** environment for `stash-live-engine` into `/opt/orumi/engine.env` on the server (never commit).
2. Set production URL overrides in `engine.env`:
   - `NODE_ENV=production`
   - `STASH_LOCAL=0`
   - `STASH_PRODUCT_ORIGIN=https://orumi.live`
   - `STASH_IMAGE_PROXY_ORIGIN=https://api.orumi.live`
   - `PORT=5000`
3. Copy `deploy/lightsail/` to `/opt/orumi/` on the instance.
4. Set `ORUMI_ENGINE_IMAGE` in `/opt/orumi/.env` (compose) to your ECR tag or local image name.
5. `docker compose --env-file .env up -d`
6. Cut over Vercel `VITE_*` URLs per `ROLLBACK.md`.

## Scripts

- `remote-bootstrap.sh` — install Docker, clone repo, build image (run on instance via SSH).
- `ROLLBACK.md` — revert to Render in minutes.