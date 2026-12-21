export const embeddingModel = 'gemini-embedding-2';
const model = embeddingModel;
export const marker = ' · embedding:' + model;

export async function embed(text: string, timeout: number, query = false): Promise<number[]> {
  const key = process.env.STASH_GEMINI_EMBED_KEY?.trim();
  if (!key) throw new Error('Missing Gemini key');
  const input = query ? 'task: search result | query: ' + text : 'title: none | text: ' + text;
  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':embedContent',
    {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: { parts: [{ text: input }] }, outputDimensionality: 512 }),
      signal: AbortSignal.timeout(timeout),
    },
  );
  if (!response.ok) throw new Error('Gemini HTTP ' + response.status);
  return validated((await response.json()).embedding?.values);
}

function validated(values: unknown): number[] {
  if (
    !Array.isArray(values) ||
    values.length !== 512 ||
    !values.every(Number.isFinite) ||
    !values.some(Boolean)
  ) {
    throw new Error('Invalid Gemini vector');
  }
  return values;
}

/**
 * Batch-embed document chunks (up to 100 texts per HTTP request) with
 * jittered bounded exponential backoff so transient 429s never stall for minutes.
 */
export async function embedDocuments(texts: string[]): Promise<number[][]> {
  const key = process.env.STASH_GEMINI_EMBED_KEY?.trim();
  if (!key) throw new Error('Missing Gemini key');
  if (!texts.length) return [];

  const body = JSON.stringify({
    requests: texts.map((text) => ({
      model: 'models/' + model,
      outputDimensionality: 512,
      content: { parts: [{ text: 'title: none | text: ' + text }] },
    })),
  });

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':batchEmbedContents',
      {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(25_000),
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      },
    ).catch((error) => {
      if (attempt >= 3) throw error;
      return null;
    });

    if (response?.ok) {
      const rows = (await response.json()).embeddings;
      if (!Array.isArray(rows) || rows.length !== texts.length) {
        throw new Error('Incomplete Gemini batch');
      }
      return rows.map((row) => validated(row.values));
    }

    const status = response?.status ?? 503;
    if (attempt >= 3 || (status < 500 && status !== 429 && status !== 408)) {
      throw new Error('Gemini HTTP ' + status);
    }
    const retryAfter = Number(response?.headers.get('retry-after'));
    if (status === 429) {
      // Batch limits can apply per input. Keep completed batches and the
      // worker heartbeat alive across the provider's minute boundary.
      const payload = await response?.json().catch(() => null);
      const details = payload?.error?.details;
      const delay = Array.isArray(details) ? details.find(d => d?.retryDelay)?.retryDelay : undefined;
      const seconds = typeof delay === 'string' ? Number.parseFloat(delay) : 0;
      const wait = Math.min(120, Math.max(1, retryAfter || seconds || 60));
      await new Promise(resolve => setTimeout(resolve, (wait + 1) * 1000));
      continue;
    }
    const backoffSec =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(20, retryAfter)
        : Math.min(12, 1.5 * 2 ** attempt + Math.random());
    await new Promise((resolve) => setTimeout(resolve, backoffSec * 1000));
  }
}
