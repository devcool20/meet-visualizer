# Orumi context notes

Tiny, shareable context docs for any coding agent picking up Orumi work. They are written by Orumi's context helper from real Codex, Cursor, Antigravity and teammate records.

- **Latest daily:** [18 Dec 2026](daily/2026-12-18.md) (first edition). New daily notes go in `daily/YYYY-MM-DD.md`; quiet days get a one-line "no new work" note.
- **All-time history:** [HISTORY.md](HISTORY.md). Starts at the first captured rebuild on 4 Dec 2026; adds only durable milestones, not every chat.
- **AWS migration (URLs + cost):** [aws-migration-checklist.md](aws-migration-checklist.md).
- **Other shared memory:** `docs/orumi-agent-memory.md` is maintained separately by the Graphify/agent-memory effort. Do not overwrite it from here.

## How these are kept

- A daily Turnstone Routine runs at about 09:00 IST, or at the first chance after 09:00 if the laptop was asleep.
- Each run reads only what is new since the last daily cut-off, then updates the daily doc, the "Latest daily" line above, and `HISTORY.md` only when a milestone changed.
- **Daily format:** TL;DR, Built and shipped, Planned/proposed (clearly unapproved), Researched/GTM, Open and next, Sources. Aim for 350-700 words. Separate shipped, local, verified and unverified claims. Keep ticket IDs and commit SHAs only when they help.
- **Never include:** API keys, tokens, OAuth codes, passwords, raw chat transcripts, conversation metadata or secrets. Summarise outcomes, decisions and open work only. Do not commit or push unless asked.

## Sources used

- **Codex:** `C:\Users\sharm\.codex\state_5.sqlite` (`threads` for repos containing `stash-live`) plus rollouts under `.codex\sessions\` and `.codex\archived_sessions\`.
- **Cursor:** `C:\Users\sharm\AppData\Roaming\Cursor\molten\molten-search-index.sqlite` (sessions/messages/bodies). IDE composer state may also hold chats.
- **Antigravity:** `C:\Users\sharm\.gemini\antigravity\conversation_summaries.db` and each conversation's `brain\<id>\.system_generated\logs\transcript_full.jsonl`; final answers are non-empty `PLANNER_RESPONSE` records.
- **Teammates:** Turnstone history for `orumi-issue`, `orumi-research`, `orumi-sales`, `orumi-social`.
- Cross-check `git log` in the repo and note any gaps in coverage.
