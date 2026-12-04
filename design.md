# Stash Live design system

Signal Room is the visual direction for the homepage and native meeting room. The homepage implements the rules below. The speaker, figures and source excerpts in its meeting demo are sample material. The native room uses the shared visual tokens and movable HTML cards. The outbound virtual-camera renderer remains a separate integration.

## One upright voice

Set every interface role in the self-hosted Manrope variable family. Use weight, size, spacing and placement to distinguish a question from an answer. Quotes, figure captions, source names and emphasis stay upright. Keep numbers and units together. Use tabular numerals where values update in place.

| Role | Desktop | Small screen | Weight and spacing |
| --- | --- | --- | --- |
| Hero | Up to 109 px | 46–88 px | 480, 0.99 leading, tight tracking |
| Section heading | 43–72 px | 36–51 px | 470, 1.045 leading |
| Sample question | 26–43 px | 26–30 px | 480, 1.16 leading |
| Answer value | 33–54 px | 33–38 px | 530, 1.2 leading |
| Body | 16 px, hero up to 23 px | 15–17 px | 450, 1.5–1.6 leading |
| Action | 12–14 px | 12–14 px | 600–650, sentence case |
| Figure label | 10–11 px | 10–11 px | 680, modest letter spacing |

## Color and material

Use the semantic variables in `src/styles/signal-tokens.css`. The paper background surrounds the content. Raised paper holds the answer. Tint describes the surface's job.

| Color | Token | Application |
| --- | --- | --- |
| Paper, `#faf8f2` | `--signal-paper` | Reading surface and navigation |
| Warm white, `#fffdf8` | `--signal-surface` | Answer and source surface |
| Ink, `#34284b` | `--signal-ink` | Primary text, selected sample, closing section |
| Muted ink, `#61596b` | `--signal-secondary` | Secondary explanations and speaker roles |
| Violet, `#64459b` | `--signal-violet` | Primary action, navigable source, emphasis |
| Lilac, `#eae2f4` | `--signal-plate` | Instrument plate and private preview family |
| Apricot, `#f3cfad` | `--signal-apricot` | Source illustrations and warm material accents |
| Sage, `#dce9de` | `--signal-sage` | Model surface |
| Green ink, `#386749` | `--signal-shared` | Published answer, paired with a label and icon |

Mark edges with a single fine rule. Panels use a 12 px radius. Pills indicate an action or a choice. Place camera overlays on an opaque, readable backing and keep decorative drawings outside video tiles. Select a contrasting focus ring on dark surfaces.

## Composition

The header, hero, demo and footer share one content edge. Desktop content occupies at most 1320 px. The mobile layout uses 16–20 px side margins. Give sections 52 px of vertical space on small screens and 65–106 px on desktop. Within a component use smaller gaps for things that belong together, such as an answer and its citation. Long explanations wrap before the user loses the line when moving their eye back to its beginning.

The homepage introduces the listening horn, demonstrates a complete question, explains the three actions, includes a local sketchpad, then answers practical setup questions. The footer offers the lobby as its primary destination. Group secondary destinations by the work people came to do.

## Buttons and controls

Use a filled violet pill for the main action, an outline for a secondary control and a text link for navigation within an explanation. Keep the label specific to its consequence. The meeting lobby opens before a user joins a call. Pinning a sample and opening its citation are independent actions. A newly selected sample begins in presenter preview. Preserve focus when content changes, expose the selected state to assistive technology and provide a visible alternative to icon-only actions wherever space permits.

On narrow screens the navigation opens below the header. Close it after a destination is chosen, on Escape or when the user taps outside. Keep the room action available while the menu is closed.

## Art direction and reusable characters

The approved landing uses an original winged elephant, climbing monkey, messenger bird and tortoise around the meeting example. The elephant follows a dotted flight route and speeds up when approached. The monkey retreats behind the demo window, the bird has a separate flight path, and the tortoise walks across the ground. Character anatomy, layout, motion timing, reusable component inputs and reference decisions are documented in [the art and interaction guide](docs/landing-art-direction.md).

The native room, card variants, finger controls, transport corrections and verification are documented in [the meeting room design](docs/MEETING_ROOM_DESIGN.md).

## Illustration and motion

Use original technical drawings with a clear silhouette, consistent oblique projection, fine hatching and one subdued spot color per material. Put leader lines next to the part they describe. Capture uses a diaphragm, reference uses stacked sheets, and presentation uses a small stage. A band of engraved signal lines ties the footer back to the listening horn. The actual answer remains selectable HTML text.

Motion follows an action. The hero instrument reacts to an explicit spoken or typed input. The waveform follows microphone energy during capture. The room tour advances through fixed chapters. Workflow instruments and footer cards have distinct repeating mechanisms. Simple hover feedback takes approximately 160 ms. Use native scroll, keyboard navigation and immediately readable section headings. Honor the OS reduced-motion preference and the session motion control in the footer. Keep the model still until a visitor changes it. Ambient garden animation freezes through the local pause control and pauses outside the viewport.

## Applying the system to meetings

| Surface or event | Visual treatment | Interaction rule |
| --- | --- | --- |
| Lobby | Paper, dark ink, one primary room action | Clearly distinguish starting from joining with a code |
| Presenter listening | Violet signal, explicit listening label | The presenter can stop capture and type instead |
| Looking up material | Keep the question and stable tray dimensions | Expose pending state and accept a newer question |
| Private answer | Light tray, title, value, source and passage | Review or dismiss before sharing |
| Shared answer | Solid backing, green edge, icon and “Shared stage” label | Make the remove action available to the presenter |
| Missing source or delivery failure | Name the failed action in the presenter tray | Offer retry, revise question or choose a saved card |
| Drawing | Sage grid, solid fill, labeled depth and orientation controls | Separate local editing from room publication |
| Small room viewport | Put controls below the stage | Keep the speaker, answer and exit control legible at once |

For a working room, obtain shared status from the room transport and test what the attendee actually receives. Local preview state is sufficient only for the homepage sample. Before rollout, verify long labels, keyboard focus, reduced motion, speech failure, stale responses and reconnection with two separate clients.

The implemented native room publishes generated or saved cards directly into the shared stage. Its violet toolbar provides move, minimize, maximize, restore and dismiss actions. A corner handle and arrow keys resize cards. Physical finger controls use one pinch to move and two pinches to resize, with synchronized layout for every attendee. The complete entry, device check, host admission, call and post-call contract is maintained in [the meeting room design](docs/MEETING_ROOM_DESIGN.md).
