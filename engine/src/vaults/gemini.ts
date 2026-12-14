const model = 'gemini-embedding-2';
export const marker = ' · embedding:' + model;

export async function embed(text: string, timeout: number, query = false): Promise<number[]> {
  const key = process.env.STASH_GEMINI_EMBED_KEY?.trim();
  if (!key) throw new Error('Missing Gemini key');
  const input = query ? 'task: search result | query: ' + text : 'title: none | text: ' + text;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':embedContent', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: { parts: [{ text: input }] }, outputDimensionality: 512 }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error('Gemini HTTP ' + response.status);
  return validated((await response.json()).embedding?.values);
}

function validated(values: unknown): number[] {
  if (!Array.isArray(values) || values.length !== 512 || !values.every(Number.isFinite) || !values.some(Boolean)) {
    throw new Error('Invalid Gemini vector');
  }
  return values;
}

// One quota-limited document must never disable interactive query embeddings.
export async function embedDocuments(texts: string[]): Promise<number[][]> {
  const key = process.env.STASH_GEMINI_EMBED_KEY?.trim();
  if (!key) throw new Error('Missing Gemini key');
  const body = JSON.stringify({ requests: texts.map(text => ({
    model: 'models/' + model, outputDimensionality: 512,
    content: { parts: [{ text: 'title: none | text: ' + text }] },
  })) });
  for (let attempt = 0; ; attempt++) {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':batchEmbedContents', {
      method: 'POST', body, signal: AbortSignal.timeout(30000),
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    }).catch(() => null);
    if (response?.ok) {
      const rows = (await response.json()).embeddings;
      if (!Array.isArray(rows) || rows.length !== texts.length) throw new Error('Incomplete Gemini batch');
      return rows.map(row => validated(row.values));
    }
    const status = response?.status ?? 503;
    if (attempt >= 2 || (status < 500 && status !== 429 && status !== 408)) throw new Error('Gemini HTTP ' + status);
    const delay = Number(response?.headers.get('retry-after')) || (status === 429 ? 62 : 2 ** attempt);
    await new Promise(resolve => setTimeout(resolve, Math.min(90, delay) * 1000));
  }
}
