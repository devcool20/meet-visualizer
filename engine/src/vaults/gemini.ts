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
  const values = (await response.json()).embedding?.values;
  if (!Array.isArray(values) || values.length !== 512 || !values.every(Number.isFinite) || !values.some(Boolean)) {
    throw new Error('Invalid Gemini vector');
  }
  return values;
}
