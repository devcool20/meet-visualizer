import { it, expect, vi } from 'vitest';
import { config } from '../config.js';
import { AiKeyResolver } from '../generation/ai-credentials.js';
import type { Store } from '../db/types.js';
import type { Encryptor } from '../util/encryption.js';

it('explicit offline generation never reads a saved credential or selects an installed cloud key', async () => {
  const previous = config.useMockGeneration;
  const getAiCredential = vi.fn(() => { throw new Error('Should not read credentials'); });
  try {
    config.useMockGeneration = true;
    const resolver = new AiKeyResolver({ getAiCredential } as unknown as Store, {} as Encryptor);
    expect(await resolver.resolve('local-user')).toMatchObject({ provider: 'mock', origin: 'mock' });
    expect(getAiCredential).not.toHaveBeenCalled();
  } finally { config.useMockGeneration = previous; }
});
