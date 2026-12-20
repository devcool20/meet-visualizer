# Vault eval harness (DEV-17)

`npm run eval` scores the real answer pipeline against a golden set.

```bash
npm run eval                        # single-doc set, offline provider
npm run eval -- --set single-doc    # pick a golden set
npm run eval -- --provider gemini   # model bake-off
npm run eval -- --filter revenue    # one case while debugging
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
| `refusal` | Unanswerables refuse; answerables do not. |

`recall` is scored before generation, so a retrieval miss stays
distinguishable from a synthesis failure — the split DEV-23's triage needs.

## Adding cases

Golden sets are plain JSON in `golden/`, fixtures are documents in
`fixtures/`. Adding a regression case means appending an object to `cases`;
no code changes. See `src/eval/types.ts` for the shape.

## Baselines

`--save-baseline` writes `baseline/<set>.<provider>.json`. Later runs compare
against it and exit non-zero if a metric drops, a metric stops being scored at
all, fewer cases pass, more escalate or error, or p95 latency grows past both
+25% and +50ms. That is the gate a DEV-23 candidate fix has to clear.

A `--filter` run scores only a subset, so it is never compared against the
baseline and cannot be saved as one.
