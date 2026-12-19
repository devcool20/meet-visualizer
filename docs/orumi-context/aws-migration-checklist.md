# AWS engine migration — cost and URL inventory

Target API host (proposed): `https://api.orumi.live` (WSS same origin). Frontend stays `https://orumi.live` on Vercel.

## Monthly cost (us-east-1, always-on, before AWS credits)

| Shape | What you get | Rough USD/mo |
| --- | --- | --- |
| **Recommended start** | 1× Fargate **1 vCPU / 2 GB** (API + in-process indexer) + **ALB** + ECR/Logs | **~$55–75** |
| **Comfortable** | Same API task **+** separate Fargate worker **2 vCPU / 4 GB** (`STASH_IN_PROCESS_WORKER=0`, `npm run start:worker` in engine) | **~$110–140** |
| **Lightsail shortcut** | 1 container service, fixed tier, no ALB tuning | **~$40–70** fixed |

Fargate math (Linux x86): ~$0.04048/vCPU-hr + ~$0.004445/GB-hr ([ECS pricing](https://aws.amazon.com/ecs/pricing/)). One **1 vCPU / 2 GB** task 24/7 ≈ **$36** compute. ALB ≈ **$16** base + **$5–25** LCU ([ELB pricing](https://aws.amazon.com/elasticloadbalancing/pricing/)).

**What AWS does *not* bill you out of:** Supabase (vault DB/search), Bedrock tokens, Gemini embed/vision, Deepgram, Clerk, PostHog — same as today.

**Latency:** Always-on removes Render free **cold start (~30–60s)**. Steady-state vault search stays Supabase-bound unless region/pooling changes. **us-east-1** engine aligns with Bedrock. PDF indexing gets faster/more reliable with **RAM headroom** (you already OOM’d at 512 MB on Render).

**PDF worker:** Already in repo — child `extract-worker` per job + optional **`engine/dist/vaults/worker.js`** (`start:worker`) when API sets `STASH_IN_PROCESS_WORKER=0`. No new queue required (polls Supabase jobs).

---

## Where the Render engine URL matters

### Must change on cutover (user-facing or signed URLs)

| Location | Variable / setting | Current in repo or docs |
| --- | --- | --- |
| **Vercel** (production) | `VITE_STASH_API_URL`, `VITE_ENGINE_WS_URL` | `.env.example` still shows `https://stash-live-engine.onrender.com` — **verify live Vercel values** (not in git) |
| **Vercel** | `VITE_STASH_PRODUCT_ORIGIN` | Should be `https://orumi.live` (Dec domain cutover) |
| **AWS Secrets** (from Render export) | `STASH_IMAGE_PROXY_ORIGIN` | Render: `https://stash-live-engine.onrender.com` — **must match new API origin** (chart/image proxy URLs) |
| **AWS Secrets** | `STASH_PRODUCT_ORIGIN` | Render yaml still has `https://stashlive.vercel.app` — should be `https://orumi.live` |
| **DNS** | `api.orumi.live` | New A/AAAA or CNAME → ALB |
| **Google OAuth** (server import only) | `DRIVE_IMPORT_REDIRECT_URI`, `NOTION_IMPORT_REDIRECT_URI` | `https://stash-live-engine.onrender.com/api/vaults/imports/callback` per `engine/src/vaults/imports.md` |
| **Notion** (legacy route) | `NOTION_REDIRECT_URI` | `engine` → `/api/notion/callback` — check Notion integration dashboard |
| **Render dashboard** | All `sync: false` secrets | **Source of truth** until copied to AWS — export full env |

### Does **not** need Render URL for today’s Drive flow

Production **`orumi.live`** uses **browser GIS token + Picker** (`googleDrive.ts`, OAuth client `221475751485-…`). Restrictions are **JavaScript origin `https://orumi.live`** and Picker **referrers** — not the engine host. `VITE_GOOGLE_PICKER_API_KEY` lives on **Vercel** only.

### Probably already `orumi.live` (confirm in dashboards)

| Location | What to check |
| --- | --- |
| **Clerk** | Allowed origins / redirect URLs for production instance |
| **PostHog** | Project URL / authorized domains — analytics keys only on Vercel (`VITE_POSTHOG_*`) and engine (`POSTHOG_*`); **no engine URL required** for ingest |
| **Supabase** | Auth redirect URLs (frontend) |
| **Google Cloud** | OAuth client authorized JS origin `https://orumi.live` (Drive connector you added) |
| **index.html** | `preconnect` → `https://clerk.orumi.live` ✓ |

### Repo code defaults (update after cutover, not blocking if Vercel/AWS env correct)

- `.env.example` — engine URLs
- `render.yaml` — `STASH_IMAGE_PROXY_ORIGIN`, `STASH_PRODUCT_ORIGIN`
- `src/app/studio/StudioPage.tsx` — fallback `wss://stash-live-engine.onrender.com`
- `virtualcam-bridge/app.py` — default `STASH_ENGINE_URL`
- `engine/src/vaults/imports.md` — callback doc
- **Chrome extension** — `manifest.json` / `constants.ts` still list `meet-visualizer.vercel.app` only; **not** `orumi.live` (extension path separate from AWS engine cutover)

---

## Engine env to migrate off Render (export + match in AWS)

From `render.yaml`, `config.ts`, and vault/meeting code:

**Core:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STASH_ENCRYPTION_KEY`, `STASH_VAULTS_ENABLED`, `STASH_LOCAL` (should be **unset/0** on AWS), `PORT`, `NODE_ENV`

**URLs:** `STASH_PRODUCT_ORIGIN`, `STASH_IMAGE_PROXY_ORIGIN`, `DRIVE_IMPORT_REDIRECT_URI`, `NOTION_IMPORT_REDIRECT_URI`, `NOTION_REDIRECT_URI`

**Auth:** `CLERK_SECRET_KEY`, `CLERK_JWT_KEY`, `CLERK_AUTHORIZED_PARTIES` (if set)

**Analytics:** `POSTHOG_KEY`, `POSTHOG_HOST`

**AI:** `STASH_AI_PROVIDER`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_BEARER_TOKEN_BEDROCK`, `BEDROCK_MODEL_ID`, `STASH_GEMINI_EMBED_KEY`, `GEMINI_API_KEY`, `STASH_VAULT_CHAT_MODEL`, `STASH_GEMINI_FAST_MODEL`, `STASH_GEMINI_VISION_MODEL`, `OPENROUTER_API_KEY`, `STASH_OPENROUTER_*`, `STASH_MANTLE_VISION_MODEL`

**Meeting:** `STASH_MEETING_ENABLED`, `STASH_MEETING_STUN_URL`, `STASH_MEETING_TURN_*`, `STASH_MEETING_MESH_LIMIT`, `DEEPGRAM_API_KEY`

**Imports:** `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET`

**Indexing tuning:** `STASH_VAULT_CONCURRENCY`, `STASH_IN_PROCESS_WORKER`, `STASH_WORKER_CONCURRENCY`, `STASH_INDEX_REFRESH`

**Optional:** `REDIS_URL`, `RENDER_GIT_COMMIT` (drop on AWS; use own release label)

---

## Cutover order

1. Render → export environment (paste to local file; never commit).
2. Stand up AWS (ECR, Fargate, ALB, TLS on `api.orumi.live`) with secrets; smoke `/health`, WS, one vault Q&A.
3. Point **Vercel** `VITE_STASH_API_URL` + `VITE_ENGINE_WS_URL` at new host; redeploy frontend.
4. Update `STASH_IMAGE_PROXY_ORIGIN` + OAuth redirect URIs in AWS + Google/Notion consoles.
5. Production test on `orumi.live`; then scale down Render.

## Not verified this session

Live **Vercel** env values (CLI login required). Live **Clerk / PostHog / Notion** dashboards. Say **implement** when ready to provision AWS and paste Render export.