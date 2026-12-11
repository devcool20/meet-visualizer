import { DocumentError, extractEvidence, type Format } from './extract.js';

process.once('message', async (message: { format: Format; bytes: Uint8Array }) => {
  const result = await extractEvidence(message.format, Buffer.from(message.bytes)).then(entries => ({ entries }), error => ({
    error: error instanceof DocumentError ? error.message : 'Could not read this file. Check the file format and try again.',
  }));
  process.send?.(result, () => process.disconnect());
});
