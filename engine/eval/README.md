# Vault eval harness (DEV-17)

`npm run eval` scores the real answer pipeline against a golden set.

```bash
npm run eval                        # single-doc set, offline provider
npm run eval -- --set multi-doc     # 4-file overlapping vault
npm run eval -- --set figures      # PDF figure captions and page citations
npm run eval -- --set single-doc    # pick a golden set
npm run eval -- --provider gemini   # one model
npm run eval -- --compare gemini,anthropic,openrouter   # bake-off table
npm run eval -- --provider gemini --judge               # + LLM-as-judge faithfulness
npm run eval -- --rpm 5             # pace requests (default 5 for hosted providers)
npm run eval -- --filter fact-q3    # substring match on id or question
npm run eval -- --save-baseline     # record the current scoreboard
npm run eval -- --json              # machine-readable, for DEV-23
```

## What runs

Fixtures on disk → `extractDocumentArtifacts` → `BM25Index` → `rankEvidence`
→ `dedupeEvidence` → `answerFromVault`. That is the shipping path, not a
reimplementation, so a score here means something about production.

The default `offline` provider makes **no network calls and needs no
credentials**, so CI can gate on this. It signals `EscalationRequired` when the
deterministic path hands off to the planner; those cases are reported as
`escalated` and only scored under a real `--provider`.

## Metrics

| Metric | Meaning |
|---|---|
| `recall` | Did retrieval surface every document that answers the question? |
| `numeric` | Is every expected figure asserted in the answer or its chart? |
| `text` | Does the answer mention the required phrases? |
| `citation` | F1 of cited documents against the expected ones. |
| `chart` | Charts satisfy `vaultChartSchema` and carry the expected labels. |
| `location` | Cited row or page, not just the document. Only scored where a case sets `expectLocations`. |
| `card` | The answer card satisfies `parseCardSpec`. |
| `faithfulness` | LLM-as-judge: every claim is supported by the evidence. Needs `--judge` and a real provider. |
| `refusal` | Unanswerables refuse; answerables do not. |

`recall` is scored before generation, so a retrieval miss stays
distinguishable from a synthesis failure — the split DEV-23's triage needs.

Every metric prints the number of cases it was computed from. On the offline
tier most cases escalate, so some means rest on a single case — `refusal
100.0% (1/40)` is not the same claim as `recall 100.0% (35/40)`, and the
scoreboard says so rather than letting both read as confidence.

`card` reads 100% by construction today, because `answerFromVault` throws on an
invalid card. It is here so that stops being true loudly rather than quietly.

`--judge` sends the question, the evidence the pipeline saw, and the answer to
the same provider and asks whether the evidence supports every claim. It costs
one extra call per answered case and is never run in CI. A case that refused is
not judged — there is no claim to check.

`--compare a,b,c` runs the set against each provider in turn and prints one
column per candidate, including tokens and cost. It cannot be combined with
`--save-baseline`.

## Cost

Every hosted run reports calls and input/output tokens, counted by wrapping the
provider so the answer and judge calls are both caught. Cost needs a rate:
`rates.json` ships empty, because a guessed price is worse than none. Add an
entry per model and the `cost` column fills in:

```json
{ "gemini-2.5-flash": { "inputPerMTok": 0, "outputPerMTok": 0, "currency": "INR" } }
```

Models with no entry report tokens only — which is what DEV-17's
accuracy-per-rupee comparison needs once the rates are filled in.

Hosted runs also report when p95 exceeds DEV-17's 3s budget, and their
baselines are keyed by model, so benchmarking two models never has one
overwrite the other's scoreboard.

## Sets

| Set | Fixtures | Cases |
|---|---|---|
| `single-doc` | 2 CSV, 1 XLSX, 1 DOCX | 40 |
| `multi-doc` | 2 overlapping pricing CSVs, a usage CSV, a security DOCX | 32 |
| `figures` | 1 PDF | 4 |

`figures` is separate rather than folded into `single-doc` because adding a
fifth overlapping document to that vault pushed its unanswerable cases into
escalation, costing the offline gate its refusal signal. DEV-17 lists
figure/caption questions under the single-doc set; this keeps the coverage
without weakening the gate.

`multi-doc` gives the two pricing files different `effective_date` and
`source_priority` values, so conflict and recency cases exercise the same
ranking `resolveClaims` applies in production.

## Running against a hosted model

Hosted providers are paced at 5 requests per minute by default, which is
Google's free-tier generate limit; raise it with `--rpm` on a paid key. Quota
and overload errors retry with the delay the API asks for; a request that
hangs gets one short retry and then gives up, because a model that is not
answering will not start within a backoff window. Per-case progress prints to
stderr, so stdout stays pipeable under `--json`.

`gemini-3.8-flash` — what `hosted.ts` defaults to — did not respond at all on
the key this was developed against. Override with `STASH_GEMINI_FAST_MODEL`
when benchmarking:

```bash
STASH_GEMINI_FAST_MODEL=gemini-2.5-flash npm run eval -- --provider gemini
```

## What the offline tier actually covers

Most cases escalate: the deterministic path answers chart-shaped questions
over a single unambiguous CSV, and hands everything else to the planner —
single-value lookups, paraphrases, XLSX tables, prose, cross-document joins
and conflict resolution. Those cases are reported as `escalated` and score
only under a real `--provider`. The offline gate is therefore narrow but
free; treat a rise in `escalated` as a regression, which the baseline does.

## Adding cases

Golden sets are plain JSON in `golden/`, fixtures are documents in
`fixtures/`. Adding a regression case means appending an object to `cases`;
no code changes. See `src/eval/types.ts` for the shape.

The XLSX and DOCX fixtures cannot be diffed, so they are generated:
`node engine/eval/fixtures/build.mjs`. CSVs are committed as text.

## Baselines

`--save-baseline` writes `baseline/<set>.<provider>.json`. Later runs compare
against it and exit non-zero if a metric drops, a metric stops being scored at
all, fewer cases pass, more escalate or error, or p95 latency grows past both
+25% and +50ms. That is the gate a DEV-23 candidate fix has to clear.

A `--filter` run scores only a subset, so it is never compared against the
baseline and cannot be saved as one.
