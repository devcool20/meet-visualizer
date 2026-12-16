import {
  DocumentError,
  extractDocumentArtifacts,
  type Format,
} from './extract.js';

process.once('message', async (message: { format: Format; bytes: Uint8Array; name?: string }) => {
  const result = await extractDocumentArtifacts(
    message.format,
    Buffer.from(message.bytes),
    message.name,
  ).then(
    (output) => output,
    (error) => ({
      error:
        error instanceof DocumentError
          ? error.message
          : 'Could not read this file. Check the file format and try again.',
    }),
  );
  process.send?.(result, () => process.disconnect());
});
