import express from 'express';
import cors from 'cors';
import http from 'http';
import { createRequire } from 'node:module';
import { config } from './config.js';
import { getStore } from './db/index.js';
import { createAuthProvider } from './auth/supabase.js';
import { DeviceAuth } from './auth/pairing.js';
import { Tier2Matcher } from './matching/tier2.js';
import { GeminiEmbeddingProvider, MockEmbeddingProvider } from './matching/gemini-embedding.js';
import { GeminiTier3Confirmer, MockTier3Confirmer, type Tier3Confirmer } from './matching/tier3.js';
import { attachWsServer } from './ws/server.js';
import { createHealthRouter } from './routes/health.js';
import { createPairingRouter } from './routes/pairing.js';
import { createCardsRouter } from './routes/cards.js';
import { createUserRouter } from './routes/user.js';
import { createNotionRouter } from './routes/notion.js';
import { NotionOAuthService, MockNotionOAuthClient } from './notion/oauth.js';
import { NotionSyncService } from './notion/sync.js';
import { RealNotionApi, type NotionApi } from './notion/api.js';
import { MockImageCache, type ImageCache, SupabaseImageCache } from './notion/image-cache.js';
import { createCardInferrer } from './notion/inference.js';
import { ReconciliationSweep } from './notion/reconciliation.js';
import { ActivitySnippetSweep } from './services/activity-sweep.js';
import { AesGcmEncryptor, type Encryptor } from './util/encryption.js';
// AI generation imports
import { AiKeyResolver } from './generation/ai-credentials.js';
import { providerFactory } from './generation/provider-factory.js';
import { CardGenerator } from './generation/card-generator.js';
import { WikipediaGroundingProvider, MockGroundingProvider } from './generation/grounding.js';
import { MockGenerationProvider } from './generation/mock-provider.js';
import { HttpImageFetcher, MockImageFetcher, createImageByteCache, ProxyImageResolver } from './images/image-fetcher.js';
import { createImageProxyRouter } from './routes/image-proxy.js';
import { createAiKeysRouter } from './routes/ai-keys.js';
import { createGenerateCardRouter } from './routes/generate-card.js';
import { cacheService } from './services/cache.js';
// Google Drive Docs Aggregator imports
import { driveDocsAggregator } from './drive/aggregator.js';
import { DriveGroundingProvider, CompositeGroundingProvider } from './drive/grounding.js';
import { createDriveRouter } from './routes/drive.js';
// Virtual Camera Engine imports
import { VirtualCamEngine } from './virtualcam/engine.js';
import { createVirtualCamRouter, attachVirtualCamWs } from './routes/virtualcam.js';
// Built-in meeting platform imports
import { MeetingRegistry, buildRtcConfig } from './meeting/registry.js';
import { randomUUID } from 'node:crypto';
import { createVaultService } from './vaults/service.js';
import { attachMeetingWs } from './meeting/signaling.js';
import { createMeetingRouter } from './routes/meeting.js';
import { shutdownAnalytics } from './analytics/posthog.js';


/**
 * Local/no-config fallback key. STASH_ENCRYPTION_KEY MUST be set to a real
 * 32-byte secret in any environment that stores real Notion tokens or
 * opted-in snippets — this fallback exists purely so the engine can boot
 * with zero credentials configured (constraint: `/health` with no
 * credentials). It is not a secret; do not rely on it for anything real.
 */
const INSECURE_DEV_ONLY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');


/**
 * Orumi engine — composition root (plan §2.9: index.ts -> server.ts +
 * ws/ + routes/).
 */
export async function buildApp() {
  const store = await getStore();
  const authProvider = createAuthProvider();
  const deviceAuth = new DeviceAuth(store);

  const embeddingProvider = config.useMockGemini
    ? new MockEmbeddingProvider()
    : new GeminiEmbeddingProvider(config.geminiApiKey);
  const tier2 = new Tier2Matcher(embeddingProvider);
  const tier3: Tier3Confirmer = config.useMockGemini
    ? new MockTier3Confirmer()
    : new GeminiTier3Confirmer(config.geminiApiKey);

  // Notion stack — mocked entirely in local/no-credentials mode so nothing
  // here ever makes a network call under STASH_LOCAL=1.
  const notionApi: NotionApi = {
    async queryDataSource() {
      return { results: [], has_more: false, next_cursor: null };
    },
  };
  const imageCache: ImageCache = new MockImageCache();
  const inferrer = createCardInferrer();
  const notionSync = new NotionSyncService(config.useMockNotion ? notionApi : buildRealNotionApi(), imageCache, inferrer, store);

  let encryptor: Encryptor;
  try {
    encryptor = new AesGcmEncryptor(config.encryptionKey || INSECURE_DEV_ONLY_ENCRYPTION_KEY);
  } catch {
    encryptor = new AesGcmEncryptor(INSECURE_DEV_ONLY_ENCRYPTION_KEY);
  }
  const notionOAuth = new NotionOAuthService(store, new MockNotionOAuthClient(), encryptor);

  // AI generation & Drive Docs aggregation stack
  const aiKeyResolver = new AiKeyResolver(store, encryptor);
  const baseGroundingProvider = config.useMockGeneration
    ? new MockGroundingProvider()
    : new WikipediaGroundingProvider();
  const driveGrounding = new DriveGroundingProvider(driveDocsAggregator);
  const groundingProvider = new CompositeGroundingProvider(driveGrounding, baseGroundingProvider);

  const imageFetcher = config.useMockGeneration
    ? new MockImageFetcher()
    : new HttpImageFetcher();
  const imageByteCache = createImageByteCache();
  const imageResolver = new ProxyImageResolver(imageFetcher, imageByteCache, config.imageProxyPublicOrigin);
  const cardGenerator = new CardGenerator({
    keyResolver: aiKeyResolver,
    grounding: groundingProvider,
    images: imageResolver,
    cache: cacheService,
  });

  const virtualCamEngine = new VirtualCamEngine({
    cardGenerator,
  });

  // Built-in meeting platform. The registry owns room state; the WS endpoint
  // is its transport. Media never passes through this process — it is a
  // signalling relay for a WebRTC mesh.
  const meetingRegistry = new MeetingRegistry({
    rtc: buildRtcConfig({
      stunUrl: config.meeting.stunUrl,
      turnUrl: config.meeting.turnUrl,
      turnUser: config.meeting.turnUser,
      turnCredential: config.meeting.turnCredential,
      meshLimit: config.meeting.meshLimit,
    }),
    log: (msg) => console.log(`[meeting] ${msg}`),
  });

  const vaultSeats = new Map<string, string>();
  const vaults = createVaultService(token => {
    const id = vaultSeats.get(token);
    const found = id && meetingRegistry.locateParticipant(id);
    return !!found && (found.room.hostId === id || !!found.entry.participant.coHost);
  }, authProvider, token => {
    const id = vaultSeats.get(token);
    const found = id && meetingRegistry.locateParticipant(id);
    return found && found.room.hostId === id ? { room: found.room, host: found.entry.participant.name } : undefined;
  });
  const app = express();
  app.use(
    cors({
      origin: true,
      credentials: true,
    }),
  );
  app.use('/api/vaults/meeting/screen-answer', express.json({ limit: '192kb' }));
  app.use('/api/vaults/meeting/archive', express.json({ limit: '4mb' }));
  app.use(express.json());

  app.use('/api/vaults', vaults.router);
  app.use(createHealthRouter());
  app.use(createImageProxyRouter(imageFetcher, imageByteCache));
  app.use(createPairingRouter(store, authProvider));
  app.use(createCardsRouter(store, authProvider));
  app.use(createUserRouter(store, authProvider));
  app.use(createNotionRouter(store, authProvider, notionOAuth, notionSync));
  app.use(createDriveRouter(driveDocsAggregator, authProvider));
  app.use(createVirtualCamRouter(virtualCamEngine, authProvider));
  app.use(createAiKeysRouter(store, authProvider, encryptor));
  app.use(createGenerateCardRouter(authProvider, cardGenerator));
  app.use(createMeetingRouter(meetingRegistry, {
    authProvider,
    requireHostAuth: !config.isLocal,
  }));

  const httpServer = http.createServer(app);
  attachWsServer(httpServer, { store, deviceAuth, tier2, tier3, generator: cardGenerator });
  attachVirtualCamWs(httpServer, virtualCamEngine);
  const meetingWs = config.meeting.enabled ? attachMeetingWs(httpServer, {
    registry: meetingRegistry,
    authProvider,
    requireHostAuth: !config.isLocal,
    speechKey: process.env.DEEPGRAM_API_KEY?.trim(),
    vaultAdmission: vaults.enabled ? {
      issue(id) { const token = randomUUID(); vaultSeats.set(token, id); return token; },
      release(token) { vaultSeats.delete(token); vaults.release(token); },
    } : undefined,
  }) : null;

  const reconciliation = new ReconciliationSweep(store, notionSync);
  const activitySweep = new ActivitySnippetSweep(store);

  return { app, httpServer, reconciliation, activitySweep, store, virtualCamEngine, meetingRegistry, meetingWs, vaults };
}

function buildRealNotionApi(): NotionApi {
  // Constructed lazily so the @notionhq/client Client() call (which needs a
  // real integration/OAuth token to be useful) only happens outside mock
  // mode. The Connection's decrypted access token is looked up per-call by
  // NotionSyncService's caller in production wiring (left as an extension
  // point — the CardsService/routes layer resolves per-user connections).
  //
  // Loaded lazily and via require() (not a static import) so that engines
  // running fully in mock mode (STASH_LOCAL=1, no Notion credentials) never
  // need `@notionhq/client` to have resolved correctly, keeping the "starts
  // with zero credentials" constraint robust to that dependency's presence.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const require = createRequire(import.meta.url);
  const { Client } = require('@notionhq/client');
  const client = new Client({ auth: '' });
  return new RealNotionApi(client);
}

async function main() {
  const { httpServer, reconciliation, activitySweep, meetingRegistry, vaults } = await buildApp();
  const stopVaults = vaults.start();

  httpServer.listen(config.port, () => {
    console.log(`[Orumi Engine] listening on :${config.port} (mode=${config.isLocal ? 'local' : 'production'})`);
  });

  reconciliation.start();
  activitySweep.start();
  // Reap rooms whose participants stopped talking to us. A disconnected socket
  // that never fires `close` would otherwise pin a code forever.
  const stopMeetingReaper = meetingRegistry.start();

  const shutdown = () => {
    console.log('\n[Orumi Engine] shutting down...');
    reconciliation.stop();
    activitySweep.stop();
    stopMeetingReaper();
    stopVaults();
    void shutdownAnalytics().finally(() => {
      httpServer.close(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

// Start server when run directly (e.g. tsx watch / node) and not in Vitest test runner
const isMain =
  !process.env.VITEST &&
  (process.argv.some((arg) => /server\.(ts|js)/i.test(arg)) ||
    process.argv[1]?.includes('tsx') ||
    import.meta.url.includes('server'));

if (isMain) {
  main().catch((err) => {
    console.error('[Orumi Engine] failed to start:', err);
    process.exit(1);
  });
}

