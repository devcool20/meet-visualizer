---
name: motion-design-engineering
description: Direct, implement and review original motion for Stash Live landing scenes and illustrations. Use for animation timing, product storytelling, responsive interactions and reduced motion.
---

# Direct the scene

Use [Thani’s motion studio article](https://x.com/HeyThani/status/2129155575241941355) as a workflow reference. Inspect the mounted route and its resting frame. Preserve the cream paper, violet ink, warm brass and botanical illustrations.

Write one sentence naming the viewer, trigger, change and takeaway. Break it into at most five beats. Give each beat a start, duration, element, property, easing and final state. Keep one main action per beat. Use the actual product state for live feedback. Avoid simulated waiting, scroll capture, continuous decorative zooms and arbitrary resets.

## Timing reference

| Trigger | Time | Direction |
|---|---|---|
| Press | 160 ms | Respond immediately and release gently |
| Load | 0–785 ms | Set the headline, then the plate |
| Spoken line | 430–1070 ms | Write the underline toward the horn |
| Answer | 950–1910 ms | Carry ink to the card and unfold the leaf from its stem |
| Paint | Two 820 ms passes | Move the roller with its mask, then hold the print |

## Build and verify

Prefer CSS transforms and opacity. Use SVG for artwork and masks. Keep animated strokes local. Reuse useSceneActive for visibility, pause hidden scenes, and clean up observers, timers and frame requests. Respect site and OS motion preferences. Leave a readable still frame with essential actions available.

Inspect opening, transition and held frames at narrow and wide widths. Check keyboard, touch scroll, pointer exit, replay, interruption and motion off. Compare each result against the brief, adjust one timing or anchor at a time, and repeat the affected checks. Report changed files, adjustable timings, new load costs and untested devices.
