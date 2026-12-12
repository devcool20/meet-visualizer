# Vault search and graphs

The vault now builds an inverted BM25 index (k1 1.2, b 0.75) from extracted Supabase evidence. It expands broad performance questions into financial terms, normalizes month names, and narrows structured rows to requested quarters and years. Optional semantic results are combined with BM25 using reciprocal rank fusion. Keyword answers do not depend on an embedding provider being available.

Indexes are cached in the engine with a 24 MiB LRU budget, isolated by owner and vault. Each question checks ready document IDs and update timestamps against Supabase before reusing an index. Reindexing or deleting a document changes that revision. Concurrent loads of the same revision share a promise. Query embeddings have a separate bounded, owner-scoped cache. Nothing is added to the public meeting card stream.

PDF extraction preserves text and ruled tables, and also recovers borderless financial tables with printed monthly/quarterly headers. A row must contain exactly one numeric value per header; totals are excluded from the monthly series. Negative currency, accounting parentheses, percentages, and K/M/B suffixes are parsed explicitly. Forecast headings stay attached to the evidence and are visible as a short qualification on the card. Scanned documents still need OCR; numeric values cannot be reconstructed from chart pixels alone.

For an unambiguous, complete calendar-quarter performance table, the engine creates the card directly from validated cells without an embedding or chat request. It prefers revenue/income, plots the three months, and shows up to three period-end metrics. Other questions use structured generation with exact cell references and server-side calculation/validation. Missing or ambiguous evidence still produces a clarification or missing-data answer. More complex questions retain model and network latency.

The answer UI shows a compact title, key figures, graph, exact plotted values and any necessary qualification. Source metadata remains on the private API for verification, but is not rendered. The meeting card has no close button or source panel. Chart preference remains available before asking a question.

## Release

1. Deploy the engine with `npm run build:engine` / `npm run start:engine` on Render. Deploy the frontend with `npm run build` on Vercel. No Supabase schema migration or extra database extension is needed for this change.
2. After the new engine is running, click **Reindex** on existing report documents. Previously ready documents are eligible too. Keep the browser open until the document returns to Ready. Old evidence is not automatically rewritten by deployment.
3. Ask “What were our Q3 performances?” against the report. Check the July–September values against the printed financial table and confirm that forecast qualification appears. Do not replace that qualification with an assertion of actual quarterly results.
4. For semantic search, authorize `amazon.titan-embed-text-v2:0` on the engine's Bedrock Runtime credentials in the configured region, then reindex again. Chat model access does not prove embedding access. `STASH_VAULT_EMBED_MODEL` optionally selects a Titan-compatible text embedding model with a 512-dimensional response. The current configured endpoint returned `ValidationException: Operation not allowed` during verification; changing application code cannot grant model access. Logs expose the error class, never credentials or document text.

## Verification on 12 December 2026

The supplied 14-page monthly report produced 337 evidence entries, including 317 structured rows, through both the source extractor and the compiled worker with its existing 192 MiB heap limit. July–September café income was recovered as 162,000 / 162,162 / 189,000, with signs and forecast context preserved for the other financial rows.

On this development computer, extraction took about 1.64 seconds, index construction 4.77 ms, median BM25 lookup over 100 warm runs 0.12 ms, and direct card assembly about 4 ms. A read-only check against the existing Supabase evidence measured 389 ms cold and 113 ms warm including the database round trip. These are individual local checks, not production latency guarantees or a large-vault benchmark. Render startup, network distance, database size and model calls still affect end-to-end latency.

The rendered card was inspected in the browser: the SVG graph was present, the full figures were visible, there was no horizontal overflow, and the answer contained no buttons, format selector or source disclosure. The repository verification command and the engine production build passed. Regression tests cover quarter selection, borderless tables, negative amounts, partial quarters, BM25 ranking, owner isolation, cache revision changes and chart evidence validation.

## Current AWS access repair

The configured IAM user is `BedrockAPIKey-bwkz`. Titan rejected both bearer and explicit SigV4 requests with `ValidationException: Operation not allowed`. Attaching the embedding policy was denied because this identity lacks `iam:PutUserPolicy`.

An AWS administrator must attach the inline policy in [stash-vault-embedding-policy.json](./stash-vault-embedding-policy.json) to the engine IAM user. It allows only bedrock:InvokeModel on Titan Text Embeddings V2 in us-east-1. If rejection persists, check the account's model availability, IAM permission boundary and organization SCPs: an Allow cannot override an explicit Deny or account restriction.

Set the authorized AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in Render (plus AWS_SESSION_TOKEN for temporary credentials), and AWS_REGION=us-east-1. Embeddings prefer SigV4 when these credentials exist; the existing bearer token can remain for chat. Restart Render, reindex the PDF, and confirm the semantic-unavailable message disappears. Model access cannot be repaired using this application's current IAM permissions.

## OpenRouter visual search (supersedes AWS setup above)

Set OPENROUTER_API_KEY only on the engine (engine/.env locally and Render in production). No key belongs in Vercel or Supabase: those components do not call the provider. With the key configured, vault embeddings use qwen/qwen3-embedding-8b at 512 dimensions, vault answers use qwen/qwen3-32b, and page descriptions use qwen/qwen3-vl-8b-instruct. All three can be overridden by the STASH_OPENROUTER_* environment variables documented in .env.example. Existing public card generation retains its configured provider.

Reindex existing files after changing embedding models. New evidence carries a model marker; semantic results from a different embedding space are excluded. PDF pages are rendered at 1200px, described and transcribed by the vision model, and stored as private PNG objects alongside the document. Retrieved visual evidence can supply an original full-page image through a 15-minute signed URL, with a concise caption. This is page retrieval, not isolated meme cropping or a claim to recognize every cultural reference. Image-only PDFs can now be indexed. Numeric charts still require exact extracted cells; vision does not estimate values from chart pixels. Deleting a document also deletes its page images. Vision indexing is sequential and takes longer than text-only extraction; all pages must finish before Ready. Provider failures leave the job failed and retryable.

The supplied key was tested successfully for a 512-dimensional Qwen embedding, visual reading of the real report cover, and a caption based on synthetic meme evidence. The actual user's meme PDF has not been supplied, so that specific reference is not yet verified.

## Compact meeting cards and follow-ups

Private answers now render through NativeCardLayer and MovableRoomCard, using the same placement, pointer, keyboard and hand gestures as public meeting cards. Their layout changes stay local and are never sent to the room socket. Selecting a vault hides the previous local public answer. Normal meeting cards use the existing responsive 142-200px width; vault plots use a 112px plot and omit the duplicate values list in this compact view. Hover/focus controls minimize, restore and expand both card types. Double-click toggles minimization; arrow keys move a focused card. The dashboard retains its full chart view.

The hand landmark debug SVG is no longer mounted. Hand detection and drawing still use the existing worker and gesture logic. The dashboard navigation and route loading fallback now use the cream/lavender palette; the extension status is optional rather than a red missing-extension alert.

Follow-ups retain the previous reporting period and metric in host-scoped history, or in the current dashboard panel. A narrow, complete quarterly numeric chart edit can use exact cells without embedding or chat calls. Loss requests retain negative source values and never negate positive profits. Ambiguous metrics, partial quarters, multiple years and unrecognized qualifiers return to the grounded generation path. Compact meeting charts use a small native SVG renderer and do not download the Recharts bundle. Dashboard charts use the static renderer below 360px of available card width.


## Static charts and voice review

Meeting plots have no tooltips, hover selection, chart keyboard controls or internal scrollbars. Card movement, minimization and expansion remain available. Labels use short months instead of repeating year, quarter and month; SVG coordinates track the available width while text remains readable. Horizontal labels and values occupy a separate row above each bar. The 320px, 390px and 768px viewport checks found no overlapping chart text or horizontal overflow; card dragging remained functional.

Private Ask Vault speech now opens an editable “Review your question” field before retrieval. Explicit spoken quarters and EBIT are normalized; recognition alternatives can recover Q3 from an ambiguous QT primary result, but never replace an explicitly recognized Q1 with Q3. Browser speech and Deepgram receive a bounded vocabulary drawn from the selected owner's vault. Unknown QT requests ask which quarter; relative years missing from the report ask for the report year. Loss search expands to operating profit evidence, asks for a period when needed, and retains original negative signs. A follow-up quarter inherits the prior loss metric.

These changes require a frontend and engine deployment, but no reindex or schema migration. Automated speech tests simulate recognizer events and verify that no request is sent until the reviewed text is submitted; they do not establish physical microphone accuracy.
