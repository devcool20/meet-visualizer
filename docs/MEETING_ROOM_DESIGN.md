# Signal Room meeting design

## Shared visual system

The entry, device check, call, waiting and failure states, and post-call screen use the landing's upright Manrope family, warm paper, plum ink, violet actions, lilac panels, fine borders and capsule controls. Source colors and timings live in src/styles/signal-tokens.css. Room layouts live in room-flow.css; card content and stage primitives live in meeting-room.css. Avoid cursive, decorative serif or monospace interface text.

## Complete journey

1. /meet accepts a code or a full invitation URL and creates a new room. It does not acquire devices.
2. /meet/:code checks camera, microphone, name and device selections. Joining without devices is supported. Hosts can require approval before starting. Finger controls are optional and start only once a card is on stage.
3. Waiting visitors see the admission screen. Hosts admit or deny them in People. Admission supplies the visitor identity, room code and media configuration needed for an actual WebRTC call. Cancelled requests leave the host queue.
4. The call offers a speaker stage or participant grid, participant focus, independent screen sharing, invitations, device settings, microphone and camera switches, chat, reactions, captions and card collections. A reserved screen-share receiver never covers a camera tile; only an active share takes the shared stage.
5. People includes host moderation and a confirmation dialog to end the room for everyone, including visitors waiting outside. Leaving alone permits host migration.
6. /meet/ended releases devices and offers rejoin or return to meetings. Ended and removed visitors cannot silently reconnect. Permission results arriving after leaving are stopped immediately.

## Card reading and controls

RoomCard renders the supported image, metric, paragraph, bullet, status, people and chart blocks. The visual hierarchy is a quiet toolbar, small brand label, clear title, optional context, and the useful content. Images have a bounded frame and solid backing. Failed images disappear while text remains. Text-only cards close the space naturally. Large cards place an image alongside its context when space allows.

Owners can drag the grip, choose left or right placement, minimize to a compact title, maximize to a reading surface, restore, resize from the corner, and dismiss. Arrow keys on the grip move the card; arrow keys on the resize handle change its size. Touch controls retain usable hit areas. Small cards retain at least 196px of width when the stage permits it.

CardSpec.roomPlacement contains normalized coordinates in the remaining stage space, roomScale contains a validated scale from 0.6 to 3, and roomPresentation is normal, minimized or expanded. Old cards default to normal at scale 1. Revisions carry the complete validated layout over the room connection. The server retains the latest card for each owner and replays active cards to late joiners, including their presentation and geometry. Cleared cards stay cleared. Camera media travels independently of these HTML layers.

The original saved card studies in docs/plans/designs informed image and text hierarchy. The current typography follows the single-family design system. Prepared metric, image and note cards are labeled as examples. Typed generation publishes a card; the live tray does not claim to be a private approval step.

## Physical finger controls

Tracking reuses the enabled call camera; it never opens a second hidden camera. MediaPipe Hand Landmarker runs in a worker with numHands set to two. The model and WebAssembly assets are served locally from public/hand. Sampling is approximately 11Hz, skips pending frames, and pauses when the document is hidden. Turning the camera or hand mode off stops the worker.

Point at your own card and pinch thumb and index finger to grab it. Keep pinching to move; release to place. Pinch with both hands over the card and pull apart to enlarge or bring together to shrink. Release below the small-size threshold to minimize, or above the large-size threshold to expand. Toolbar controls always provide an alternative.

Pinch measurements use palm-relative thresholds with separate grab and release boundaries. Updates are sent at most about four times per second, plus the final release. Changing cards or camera sources cancels or completes the current gesture safely. Landmark data stays in the browser; only card geometry is shared.

## Local operation and verification

Frontend: http://127.0.0.1:5173/meet. The ignored .env.local currently targets the backend on port 5004. Start the backend with STASH_LOCAL=1 and STASH_MOCK_GENERATION=1 for deterministic offline card generation. Explicit mock generation overrides saved and environment credentials. Without that flag, normal provider selection applies. The configured cloud model returned a model-not-found error during this work; real provider generation remains dependent on correcting that configuration.

Verified with separate Chrome browser contexts and browser-provided test camera/microphone streams: bidirectional video and audio, grid and focus changes, camera off/on, device settings, invitations, typed generation, shared movement and resizing, minimize/maximize/restore, chat, host mute, leave cleanup and rejoin. Mobile checks cover 390px preflight, device-off joining, image cards, expanded cards and reachable controls. Permission denial still allows joining. Admission, queue cleanup, cancelling an end action and ending seated/waiting visitors were tested through the actual local room transport.

The real local tracking model starts and processes camera frames. Injected landmarks verify one-hand movement, two-hand enlargement/shrinking, release and worker cleanup. This does not establish physical-hand accuracy under varied lighting. Long calls, actual screen-picker behavior, physical devices and cross-network TURN behavior require separate device testing. The transport remains a bounded WebRTC mesh rather than a large-call SFU.

Production needs both frontend and engine deployment because admission and card layout depend on the updated shared protocol. The homepage product tour remains a separate predefined demonstration built in code.

The main Stash action opens the tray on a quick tap or Enter. Holding for 250ms starts voice capture; releasing ends it without also opening the tray. A browser without speech recognition retains the tap action. The partial-phrase option applies during a voice hold. Browser checks covered both tap and hold with an instrumented recognition adapter. Screen-share delivery and stop were checked with a generated canvas stream; the operating system picker itself was not automated.

