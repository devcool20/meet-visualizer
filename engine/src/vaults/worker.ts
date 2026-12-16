import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';
import { indexNext } from './service.js';

async function main() {
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    console.error('[vault-worker] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
    process.exit(1);
  }
  const db = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  let running = 0;
  const maxConcurrent = Math.max(1, Number(process.env.STASH_WORKER_CONCURRENCY || 2));
  const tick = () => {
    while (running < maxConcurrent) {
      running++;
      void indexNext(db)
        .catch((err) => {
          console.error('[vault-worker] job error:', err instanceof Error ? err.message : err);
        })
        .finally(() => {
          running--;
        });
    }
  };
  const timer = setInterval(tick, 1000);
  console.log(`[vault-worker] started (concurrency=${maxConcurrent})`);
  tick();
  const shutdown = () => {
    clearInterval(timer);
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void main();
