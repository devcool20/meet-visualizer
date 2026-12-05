# Signal Room / art and interaction

## Intended experience

A precise meeting tool lives inside a small illustrated world. Give visitors something to try as soon as they understand the offer. The source-backed sample and drawing surface provide two different hands-on experiences. Time on page is an outcome to measure after release. This implementation makes no claim that visitors will stay five minutes.

Keep Manrope upright throughout. Paper, violet ink, lilac, apricot and sage remain the palette. Use the existing illustration linework to connect the listening horn to the animals. Warm accent colors belong to materials and characters. Violet carries interactive emphasis.

## Layout specification

The compact hero gives the headline and listening instrument equal columns. The complete horn fits within its plate. A raised “Press me and speak” button starts optional speech input. The typed field and example action exercise the same visual response without a microphone. A thought travels along the horn's input/output path and emerges as a small card, sketch or paper-carrying bird.

The signal strip is connected to the listening instrument. During capture its amplitude follows microphone energy. Its status names the active microphone, a captured thought, or the ready state. It releases the microphone when listening ends or the hero leaves view.

The room demonstration is a fixed five-chapter product tour, authored in React and SVG. Illustrated participants replace the old recorded clip. Buttons advance the question, source, shared card, pinch placement and sketch scenes. The toolbar opens fixed source, people and conversation popovers. Play advances chapters while the tour is visible. The sketch scene is labeled as a preview. The actual native room is available through its lobby link.

The tour sits inside the idea garden. The elephant follows the dotted path, changes direction at its endpoints and accelerates when approached. The bird follows a separate route. The monkey climbs, alternates its limbs and retreats below the docked window when approached. The tortoise traverses the full ground strip with an alternating gait. The garden pause control freezes the paths and articulated parts.

The three workflow instruments each have a repeating mechanism. The capture diaphragm compresses, the source sheets fan, and the projector draws its frame and pulses its chart strokes. The sketchpad follows with a square drawing surface beside a true 3D view. The character section and setup questions lead into the footer, where three small paper cards travel along the signal ribbon.

## Character construction

All four animals are original React SVG illustrations. The elephant has articulated wings and ear, a lilac body and an apricot satchel. The monkey has separate tail, arm and leg movement on a tree with wind-driven leaves. The bird carries a paper message on its own flight lane. The tortoise has separate feet and a horizontal walking route.

The path coordinate system is normalized to scene width. Character size adapts separately, keeping the small-screen figures readable. Bird and elephant use different horizontal lanes and altitudes. The hero bird follows its own curved flight above the instrument plate.

Decorative copies remain outside the accessibility tree. The elephant and monkey use labeled buttons so their reactions can also be triggered by keyboard or touch. Sources, values, tour controls and all instructional text remain selectable HTML.

## Motion and lifecycle

| Trigger | Result |
| --- | --- |
| Scene enters view | The path animation resumes from its current progress |
| Approach or activate the elephant | Its speed eases up briefly, then returns to cruising speed |
| Approach or activate the monkey | It retreats below the room window, then returns |
| Garden pause | Character positions and limb cycles freeze |
| Tour chapter | Transcript, context tray and fixed product scene change together |
| Tour play | Advance chapters every 5.5 seconds while visible |
| Listening instrument | Show microphone energy, then run the input-to-output thought sequence |
| Flow illustration enters view | Start the instrument's own repeating mechanism |
| Footer enters view | Advance the three paper cards along its curved signal |
| Reduced motion | Freeze decorative motion and show final content states |
| Component unmount | Stop capture, close audio resources, cancel frames and dispose 3D resources |

The microphone is acquired only after its explicit button is pressed. Browser speech transcription may be unavailable or denied. Both cases have a visible message and a typed fallback. The hero's three output recipes are local presentation examples. They do not perform open-ended AI generation.

## Sketch geometry

The input drawing surface stays square at every breakpoint. This prevents a circle drawn with a finger from becoming an ellipse because of display stretching. Cleanup simplifies small hand wobbles, preserves aspect ratio and snaps near-elliptical closed contours to a smooth ellipse. Crossing lines, very narrow shapes and shapes with insufficient enclosed area are rejected while retaining the preceding valid shape.

Three.js ExtrudeGeometry triangulates the contour, adds a restrained bevel and uses lit materials to show depth. The original cleaned profile remains visible beside the model. OrbitControls rotates the 3D view. Circle and block provide precise starting profiles. This is outline extrusion, with no inference of hidden geometry or full CAD topology. The renderer loads when the sketch section is first reached, renders on demand and disposes geometries, materials and controls on unmount. [Three.js extrusion](https://threejs.org/docs/pages/ExtrudeGeometry.html), [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html)

## Reusable components

| Component | Responsibility |
| --- | --- |
| `ListeningHero` | Input state, optional microphone capture, energy signal, typed fallback and the instrument's thought-to-output animation |
| `MeetingExample` | Fixed tour chapters, playback state and context popovers |
| `DemoPortrait` | Code-rendered participant portraits with subtle speaking and blinking |
| `IdeaGarden` | Path progress, speed changes, monkey reaction and scene pause |
| `GardenAnimal` | Instance-safe vector definitions and separate anatomical groups |
| `useSceneActive` | Visibility, foreground status, reduced motion and first-visit tracking |
| `SketchBench` | Square drawing input, contour validation and lazy 3D renderer |
| `prepareOutline` | Shape-preserving cleanup, ellipse fitting and invalid contour detection |
| `ThoughtTrail` | Three footer cards traveling along the signal ribbon |
| `Instrument` | Capture, source and stage mechanisms with visibility control |

The components live in `src/app/landing`. The landing's current motion and layout overrides live in `experience.css`, after the underlying Signal Room and garden rules. Native meeting components remain independent of the tour.

## Reference review and decisions

The linked resources were reviewed as public reference material on 4 December 2026. Availability and marketing counts can change. Each retained idea is implemented with original artwork and the project's existing React and Motion stack.

| References | Observed material and decision |
| --- | --- |
| [Tines](https://www.tines.com/) | Product narrative and illustrations. Retain the idea of a legible product surface surrounded by an animated world. Keep Stash Live's own characters and geometry. |
| [beUI](https://beui.dev/), [Rare UI](https://www.rareui.com/), [shadcn/ui](https://ui.shadcn.com/docs/components) | Interactive component catalogues. Existing project controls already supply the needed primitives. Directly triggered character delivery is the new interaction. |
| [Footer Design](https://www.footer.design/) | Gallery includes illustrative, animated and typographic categories. Carry a character into the closing surface and retain useful destination groups. |
| [Fonts In Use](https://fontsinuse.com/), [Font In Logo](https://www.fontinlogo.com/) | Typography archives. Retain the approved upright single-family system. |
| [Siteinspire](https://www.siteinspire.com/), [Recent](https://recent.design/), [Landdding](https://landdding.com/), [on.design](https://on.design/) | Broader composition and visual-design galleries. Use the garden as the page's distinctive composition and keep generous reading space around it. |
| [60fps](https://60fps.design/) | Motion-reference catalogue. Keep small movements attached to a part and provide immediate control feedback. |
| [MotionSites](https://motionsites.ai/), [Motion](https://motionin.design/), [SceneAI](https://sceneai.art/) | Prompt and interactive-section libraries. Use the single delivery interaction as the central motion idea. |
| [Backgrounds Supply](https://backgrounds.supply/), [Paper Animation](https://paperanimation.ai/) | Background tools and image-based paper animation. Use lightweight vector hills and articulated groups that respond to pause and reduced motion. |
| [Modulify](https://modulify.ai/), [Wonderlist](https://wonderlist.design/), [posts.design](https://posts.design/), [Iconly](https://iconly.design/) | Site-building, Figma, social and icon resources. Their public pages were inspected for fit. This pass uses the existing brand, icons and application. |
| [Are.na](https://www.are.na/) | Public collection platform. No particular collection was supplied. The woodland, instrument engraving and paper-message motifs are authoring choices in this pass. |
| [Construct creator](https://www.tobiadonadon.com/) | Public creator page was reachable. The supplied Construct workflow calls for a keyed MCP. Its private library and design guide were unavailable in this session. |
| Scrolltide main site, components and shaders, Godly, Land-book, Logotouse, and the four-d spelling of Landddding | These URLs could not be accessed through the research tool. No code or assets from them are included. |

## Review criteria

Exercise the page in motion. Verify the complete horn is visible, the bird stays clear of the plate labels, the microphone is released, and every tour chapter has a purposeful next action. Inspect both image and source text. Check that animals move along their routes, the monkey retreats, the tortoise crosses the scene and pause freezes everything. Draw a triangle and a circle, compare each with the 3D model, then try a crossed outline.

Check 320, 390, 768 and 1440 px. Check the browser speech-result path and microphone cleanup separately from actual speech-recognition accuracy. Verify all typed alternatives. Physical microphone transcription accuracy remains browser and device dependent.


## Listening instrument revision (5 December 2026)

The listening illustration now requests a real card through /api/demo/generate-card. Curved traces enter the narrow mouth and leave the bell; colored tiles compose into the editorial answer. Typed and transcribed inputs use the same path. Waiting, failure and completion follow the actual request. Generated cards use upright Manrope title and supporting-text roles throughout. No cursive or monospace face is added.

The public endpoint uses a dedicated demo identity and server credentials, without reading a visitor's private library. It accepts 2 to 220 characters and applies a process-local limit of six requests per minute per address and thirty requests per hour overall. A shared limiter is needed to enforce one budget across multiple server instances. Qwen's old Bedrock identifier is normalized to qwen.qwen3-32b for Mantle authentication, including format fallback; IAM keeps its configured identifier.

All four animal vectors were redrawn with separate anatomical joints. Wings, shoulders and alternating legs animate independently. The bird and elephant follow disjoint closed routes; the tortoise walks off the scene and restarts outside its boundary. Character selectors reuse these same drawings. Hero flight uses a small smooth arc clear of the capsule navigation. Footer cards follow their actual SVG guide curve, with visibility-based pause and resume.

Sketch cleanup now recognizes rectangular traces, retains polygon corners and ellipse proportions, and rejects widely open or crossed outlines. Bevels and edge ink make the resulting solid easier to read. This remains silhouette extrusion rather than semantic reconstruction of arbitrary multi-stroke drawings.

Verified locally with mock generation disabled: live Bedrock answer with person image, typed submission and voice transcription adapter, generated-card font consistency, desktop and 390px overflow, character reuse and footer layout. Physical voice transcription depends on the browser speech service and was not simulated as a successful human microphone test.


## Hero proportion and signal revision

At browser zoom 100%, the desktop hero reserves 100px above content for the capsule navigation and roughly 50px for the signal strip. Its remaining viewport height centers a two-column composition. Headline size is bounded at 68px; the instrument drawing is 230px tall on short desktop screens and 265px otherwise. Section labels keep the heading's Manrope family, using normal case, restrained weight and ordinary letter spacing.

The output signal is a canvas field of 2,000 fine particles, not separate outgoing wave strokes and large rectangular tiles. Each particle follows a cubic path from the bell opening to a cell in the answer's measured bounds. The completed field dissolves as the compact card resolves. A preview contains a title, one short explanation, an optional thumbnail and one source line. It omits article-length paragraphs, lists, duplicate subtitles and decorative header/footer copy. Full CardSpec data remains intact for other product surfaces.

HeroMessenger uses a rounded perimeter route with reserved top/bottom lanes and side gutters. Its geometry responds to the hero size; dropped envelopes stay at the left and right edges. Animation pauses outside the viewport and under reduced-motion preferences. The demo garden's elephant and bird now travel along separate forward routes, fading at their endpoints instead of squashing or abruptly mirroring at turns. Monkey movement pivots at the branch grip.

Verification covers hero bounds at 1280x720, 1366x768, 1440x900 and 1920x1080, a 390px mobile overflow check, compact content, and sampled bird movement without overlap with navigation, copy or instrument. Layout fixtures exercise long generated content without using live requests as a substitute for deterministic visual checks.
