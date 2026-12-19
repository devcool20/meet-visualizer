<div align="center">

<img src="public/og-preview.png" alt="Orumi — Ask out loud. See the answer in your call." width="720" />

# Orumi

### Ask out loud. See the answer in your call.

**The live meeting agent that turns spoken questions into sourced charts and data cards beside your shoulder — while you stay face to face with your audience.**

[Live product](https://orumi.live) · [Join a meeting](https://orumi.live/meet) · [Docs](https://orumi.live/docs) · [Help centre](https://orumi.live/help)

</div>

---

## Why Orumi

Great presenters lose the room the moment they share their screen. Their face shrinks to a thumbnail, eye contact breaks, and the conversation stalls while someone hunts for the right slide or tab.

Orumi keeps you full-size and on camera. When a number comes up or someone asks a question, the answer appears as a compact, readable card — a metric, a chart, a comparison — right inside your video, with no screen sharing and nothing for your audience to install.

Built for the moments that matter: sales calls and QBRs, fundraise and board updates, product demos, team standups and all-hands — any conversation where the numbers live in your documents, not in your head.

## What Orumi does

- **Ask naturally, by voice or text.** No trigger phrases and no hotkeys to memorise in a call. Speak the way you normally would, or type when you prefer quiet. Orumi works out what you meant and retrieves the answer.
- **Answers grounded in your own documents.** Upload PDF, DOCX, CSV and XLSX files to private vaults. Orumi indexes them and answers with figures and charts drawn from the source, citing the file and page or sheet. If the document has no exact figure, it says so rather than guessing.
- **Cards made for live video.** Compact glass cards with high-contrast typography, designed to stay legible through aggressive video compression. Metrics, line and bar charts, comparisons, explainers, team cards and a movable insight card. Cards can be dragged and resized to fit your frame.
- **Cards in the picture, not on top of it.** In an Orumi meeting the card is composited into your outgoing camera feed, so every guest sees it at full quality. Your face stays on screen the entire time.
- **A meeting room built for presenting.** Start a room in your browser and share an invite code — no account needed to join. Guests get a device-check lobby, and the host admits them from a waiting queue. Screen share sits *beside* your face instead of replacing it, captions are generated on the speaker's device, and chat, reactions and a card rail keep every card available to read properly afterwards.
- **Private where it should be, shared where it helps.** General data cards appear for the room; answers from a private vault, greetings and clarifications stay visible only to you.

## How it works

1. **Bring your sources.** Upload documents to a private vault or connect a workspace your team already keeps its numbers in.
2. **Speak naturally.** Ask the question you would normally ask — Orumi's engine works out the intent without a trigger phrase.
3. **The engine matches and verifies.** It retrieves the relevant evidence from your vaults or the web, checks the figures and builds a structured, cited card.
4. **It lands beside you.** The card is rendered into your camera feed within the flow of the sentence, for everyone in the room, and stays in the card rail afterwards.

## Workspaces and integrations

Orumi reads directly from the tools you already keep your numbers in, so the overlay shows the same data your team maintains.

| Workspace | Status | What it brings into the call |
| --- | --- | --- |
| **Notion** | Available | Database records and live workspace tables as structured cards |
| **Google Drive** | Available | Presentation decks and spreadsheet charts without leaving the call |
| **Airtable** | Beta | Live inventory rows and customer records as structured cards |
| **HubSpot** | Beta | Pipeline value, deal stages and activity logs on the fly |
| **Slack** | Beta (requires admin) | Channel alerts and workspace notifications as they happen |
| **Salesforce** | Planned | Pipeline dashboards and customer growth figures |

Prefer your existing meeting tool? Orumi also offers a Chrome extension that brings cards over your camera in Google Meet. The flagship experience is the Orumi meeting room at [orumi.live/meet](https://orumi.live/meet).

## Privacy and control

- **Your call stays peer-to-peer.** In Orumi's own meeting rooms, audio and video travel directly between participants over WebRTC with DTLS-SRTP. Orumi's servers relay the connection and hold the room's cards — not the media.
- **What you say is not stored by default.** An optional setting, off by default, can keep near-miss phrases for 24 hours so you can tune how Orumi responds.
- **Your vault, your control.** Vaults belong to the host; guests do not own them. Private-vault answers are shown only to the speaker. When you connect Notion, only the pages and databases you choose are shared.
- **Credentials stay server-side.** Connected API keys and workspace tokens are handled by Orumi's backend, never exposed in the browser.

## Get started

**Try it now** at [orumi.live](https://orumi.live) — use the live voice demo on the landing page, or [open a meeting room](https://orumi.live/meet), start a meeting and share the invite code.

To present from your own documents:

1. [Sign in](https://orumi.live/signup) with Google.
2. Create a vault and upload your PDF, DOCX, CSV or XLSX files.
3. Wait for the documents to show ready on your [dashboard](https://orumi.live/dashboard).
4. Open a meeting, select your vault, and ask your first question out loud.

Use an up-to-date Chrome or Edge browser and allow microphone and camera access. Guests joining by invite link only need the link and a display name.

---

## For developers

- **Documentation:** [orumi.live/docs](https://orumi.live/docs) — setup, architecture, the meeting platform and configuration.
- **Help centre:** [orumi.live/help](https://orumi.live/help) — cards, rehearsing, privacy and troubleshooting.
- **Repository layout:** the web app lives in `src/`, the realtime answer engine in `engine/`, shared card contracts and renderers in `packages/`, and the Chrome extension in `extension/`.

```bash
npm install      # install workspace dependencies
npm run dev      # start the local web app
npm run verify   # typecheck, test and build everything
```

---

<div align="center">

**Orumi — ask out loud, see the answer in your call.**

© 2026 Orumi Inc. All rights reserved.

</div>
