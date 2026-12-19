# Engine rollback (Render ↔ AWS Lightsail)

Production fallback stays **Render** until you deliberately turn it off.

## Quick rollback to Render (~5 minutes)

1. **Vercel production** — set:
   - `VITE_STASH_API_URL` = `https://stash-live-engine.onrender.com`
   - `VITE_ENGINE_WS_URL` = `wss://stash-live-engine.onrender.com`
2. Redeploy the frontend (Vercel production deploy).
3. Confirm Render env still has:
   - `STASH_IMAGE_PROXY_ORIGIN` = `https://stash-live-engine.onrender.com`
   - `STASH_PRODUCT_ORIGIN` = `https://orumi.live`
4. Smoke test: `https://stash-live-engine.onrender.com/health` and a vault question on `https://orumi.live`.

## Roll forward to AWS again

1. DNS: `api.orumi.live` → Lightsail static IPv4 (see `deploy/lightsail/README.md`).
2. Vercel production:
   - `VITE_STASH_API_URL` = `https://api.orumi.live`
   - `VITE_ENGINE_WS_URL` = `wss://api.orumi.live`
3. Engine env on the server:
   - `STASH_IMAGE_PROXY_ORIGIN` = `https://api.orumi.live`
   - `STASH_PRODUCT_ORIGIN` = `https://orumi.live`
   - `STASH_LOCAL` unset or `0`

## Lightsail recovery snapshot

Before risky changes, create a snapshot in Lightsail: **orumi-engine** → Snapshots.

Pre-deploy snapshot name used in this migration: `orumi-engine-pre-deploy-20261219` (create manually if missing).

## Do not delete Render yet

Keep the Render service **suspended or running at free tier** until AWS has been stable for several days.