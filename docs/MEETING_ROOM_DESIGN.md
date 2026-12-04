# Stash Live meeting room

## Visual contract

Use the upright Manrope family, paper and lilac surfaces, violet actions, fine rules and pill controls from the landing. The main camera stage has a generous, stable frame. Other participants sit in a filmstrip below it. Selecting a participant focuses their tile. A screen share takes the main area while participant cameras remain accessible.

The lobby checks devices and the visitor's name before entering. The room retains its invite, microphone, camera, screen sharing, captions, people, chat, reaction, host moderation and leave controls. Cards have their own tray. On desktop the open tray reserves space beside the camera stage. On small screens it opens over the room with a close action.

The homepage presents the room structure through a fixed product tour built in code. Its participant portraits are SVG illustrations. Buttons advance predefined scenes and open context popovers. The sketch scene is labeled as a preview. The live meeting lobby remains a separate destination. Physical finger control continues to run in the actual meeting room.

## Card composition

The saved designs in `docs/plans/designs/card-system-archetype-person-with-image.html`, `card-system-archetype-person-no-image.html`, `card-system-archetype-business-metrics.html` and `card-system-context-in-video-720p.html` informed the reading hierarchy and placement beside a speaker. Current typography follows the approved single-family direction.

| Part | Appearance |
| --- | --- |
| Movement strip | Light lilac, visible grip, left and right placement controls and owner-only dismissal |
| Heading | Small Stash Live label, clear title and secondary context |
| Numerical answer | Large upright value with a small unit or explanation |
| Image | Contained image with bounded height, rounded corners and a solid backing |
| No image | Heading and content close the space naturally |
| Failed image | Remove the unavailable image and retain all accompanying text |
| Text and list | Short, readable passages with a clear line length |
| Chart | Violet stroke or bar, readable labels and semantic numeric values |
| People | Small labeled initial circles |
| Card surface | Nearly opaque warm paper, violet-gray border and a restrained separation shadow |

`RoomCard` renders every supported CardSpec block. Image URLs are checked by the existing card contract before sharing. A source can be shown as subtitle or text from the authored card. The renderer does not invent citations. Prepared metric, image and note examples are explicitly labeled in the tray.

## Placement

A room card is a selectable HTML layer over the native stage. The camera travels independently. Drag the grip, use a finger on a touch screen, use arrow keys while focusing the grip, or choose left or right.

The optional `CardSpec.roomPlacement` stores normalized X/Y coordinates from 0 to 1 in the available stage area after subtracting card dimensions. This keeps the card within the stage as its size or the receiver's viewport changes. Cards created before this field was added use their existing left/right preference, with right as the fallback.

The owner controls movement. The same validated card is broadcast with a newer revision on placement changes. Each client renders the most recent card for each owner. Multiple simultaneous cards can occupy overlapping positions. Owners can move or dismiss them. Side settings also update the current card.

## Physical finger control

Hand control is opt-in. It uses MediaPipe Hand Landmarker 1.3.0 and a versioned Google hand model. The model and WebAssembly assets are served from `public/hand`. Loading begins when hand mode is enabled. Detection runs in a worker so inference does not occupy the meeting UI's main JavaScript thread. It samples decoded frames at approximately 11 Hz and skips frames while a result is pending.

1. Put a card on stage and press “Move with fingers.”
2. Show one hand. A cursor follows the index fingertip.
3. Move the cursor onto your card, then pinch thumb and index finger.
4. Keep pinching while moving. Release to place the card.
5. Stop hand control to release its worker and any camera acquired specifically for hand tracking.

Pinch distance is measured relative to palm length. Separate grab and release thresholds reduce repeated toggling at the boundary. Losing sight of the hand places the current card. Pointer and keyboard controls remain available. Movement is sent at most about four times per second while pinching, plus the final release.

When a call camera stream exists, the tracker reuses it. The homepage preview, or hand mode with no active call camera, obtains a camera specifically for tracking. Tracking does not request a microphone. The worker and owned camera stop on unmount or when the mode is turned off. Landmark inference stays in this browser. Card positions travel over the meeting connection.

The model started successfully with a browser camera stream in verification. Injected landmarks verified grab, movement, release and stop. Physical hand accuracy under different lighting and camera angles remains to be tested on actual devices. [MediaPipe Hand Landmarker documentation](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)

## Real room corrections

The answering peer previously preallocated its own three transceivers before applying the offer. Chrome appended another set when it received the offer, leaving the answering camera on an unnegotiated sender. The offerer now creates the media sections. The answerer adopts those sections and attaches its tracks before answering. The negotiation regression test models that behavior and checks that each connection retains exactly three transceivers.

Remote audio now has independent playback elements, with an explicit enable action if browser autoplay is blocked. Camera tiles remain muted to avoid duplicate sound. Native card movement uses DOM layers, so unused video compositors no longer run for each room participant. Expired generation requests are invalidated so a late result cannot unexpectedly publish after a timeout. Dismissed cards are also removed from the room snapshot so they stay dismissed when a new attendee joins. Microphone analysis and screen-share sources retain stable stream identities across UI updates.

## Local verification and deployment

The ignored `.env.local` points the local website at `http://127.0.0.1:5001`. The backend is running in its documented local development mode with seeded data. This supports testing real peer media and room events. Deployment requires updating the backend and frontend together so both validate and preserve `roomPlacement`.

Two separate browser contexts verified bidirectional video frames, remote audio playback, card receipt, shared left/right movement, keyboard placement, chat, dismissal and leaving. The homepage controls, image/text card switching, fixed navbar and layout were checked at 320, 390, 768 and 1440 px. Hand tracking model startup and landmark-driven control were checked separately.

Long-duration calls, physical-device performance, screen-sharing capture prompts, physical hand accuracy and cross-network TURN behavior require further device and network testing. The existing room uses a bounded WebRTC mesh. Larger-scale conferencing requires separate transport work. This pass does not establish Google Meet-scale reliability.

