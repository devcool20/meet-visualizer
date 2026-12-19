# Meeting context handoff

Use the existing extraction pipeline for selected Drive or Notion exports. Map each imported revision to its authorized internal document ID. Never use a provider filename as an access check.

The optional focus argument to answerFromVault accepts documentIds and selectedText. Omission means all supplied evidence. An empty ID list means none. The engine filters candidates before conflict resolution and chart execution. This final filter alone cannot implement meeting permissions.

Before connecting the UI, scope the manifest, session history, warm rows and search_vault query to authorized selections before ranking or limiting. Include selection and revision in cache keys. Bypass shared caching for screen selections. Test switching selections with the same question and a warm cache.

For DEV-35, pass only explicitly selected text as a temporary hint. Never persist it in card history. For a selection-dependent question, resolve the subject before direct chart lookup. No gesture listener or capture is installed here.

For DEV-36, retain the same card ID and positioned wrapper during updates. Replace the pending content inside that wrapper. Its observer measures the actual height. Keep headings draggable and the body scrollable. Publish only verified values to participants.
