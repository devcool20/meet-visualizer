# A meeting-first Stash Live

## What exists

The current landing rotates example topics every 4.2 seconds and then introduces the workflow, Meet platform, engagement problem and integrations across separate sections. The native room has a card rail, browser speech recognition, an engine generation request, a canvas compositor and a separate card broadcast. The rail already offers typed input and a library. Keep those routes accessible while testing the rebuild.

One concrete failure mode is visible in `src/app/meet/hooks/useStashLiveCards.ts`. Its 12-second timer sets the UI to failed, but leaves the request current. A late successful response can still set the card live and broadcast it. A user who has moved on could unexpectedly share the old answer. Runtime latency and the frequency of this problem have yet to be measured.

## Proposed structure

| Surface | Main action | What leaves the surface |
| --- | --- | --- |
| Landing | Try a single sample meeting moment | Choice to start or join a room |
| Lobby | Check devices, choose meeting sources, choose when listening starts | Explicit room settings and invitations |
| Room | Speak, ask by text or sketch while people remain visible | Suggested material stays with the presenter until shared |
| Presenter tray | Read an answer with its citation, inspect a sketch, share or dismiss | One deliberate change to the shared stage |
| Shared stage | Read a pinned answer, inspect a source excerpt or move a model | Shared item identity, position and revision |
| Meeting record | Reopen the source, decision or model after a call | A short ordered record of shared items |

## What to build and prove after design approval

1. **Prove one end-to-end meeting path.** Start with the native room. Use two independent clients and a seeded source to trace speech or typed input, generation, source verification, presenter preview, publish and attendee render. Timestamp each boundary. Measure median and 95th percentile time to usable answer and time from publish to remote paint separately. Keep prepared material available while generating.
2. **Make shared state explicit.** Keep candidate results private. Require a current request ID before accepting a response and invalidate expired requests. Give each publish, dismiss and move a room sequence number. Reconnect from a snapshot plus newer events. Distinguish delivery failure, missing sources and unavailable speech input in the tray. A separate presentation adapter can later render the same shared state into a virtual camera.
3. **Choose a format by the answer.** Use a pinned line for a date, a small comparison for two values and a source-backed excerpt for a claim. Give all three a visible source and room visibility state. If the source cannot support an answer, keep the question in the tray for clarification.
4. **Start drawing with a bounded promise.** One flat outline becomes an extruded solid. Move, turn and share it as a room object. The Form Studio concept demonstrates local extrusion and placement. Freehand inference of hidden geometry, photorealistic reconstruction and editable CAD require separate feasibility work. For sharing, send the contour, depth and transform once, then send transform changes with ownership and revision checks.
5. **Test a full-length call.** Run two clients for two hours with working audio/video, repeated questions, a source change, overlapping requests, a reconnect and object moves. Compare attendee state with the presenter, track memory growth and log dropped frames. Set latency targets from measurements on the intended devices and network. This design pass includes no live-call benchmarks.

## Approval choice

Choose Signal Room if recognition of the core meeting problem matters most, Meeting Editions if source trust and retrieval lead the pitch, or Form Studio if sketching should be the product's front door. All three prototypes run locally without accounts or meeting devices.
