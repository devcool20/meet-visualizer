This Figma Make file includes components from [shadcn/ui](https://ui.shadcn.com/) used under [MIT license](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md).

This Figma Make file includes photos from [Unsplash](https://unsplash.com) used under [license](https://unsplash.com/license).

---

## Content Attribution

### Wikipedia / Wikimedia

[Wikipedia](https://www.wikipedia.org/) content and [Wikimedia Commons](https://commons.wikimedia.org/) images are used under the
[Creative Commons Attribution-ShareAlike 4.0 International License (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/).

AI-generated cards that include Wikipedia-sourced content display a `Source: Wikipedia · <title>` footer. Cards without a verified source display `Unverified · AI-generated`.

Generated card images are proxied through the Stash Live engine's image cache and served with `Access-Control-Allow-Origin: *` to the browser's video pipeline. Original image URLs are never exposed to the client.

The Wikimedia REST API is queried with a descriptive `User-Agent` header (`StashLive/0.1`) as required by the [Wikimedia API usage guidelines](https://foundation.wikimedia.org/wiki/Policy:User-Agent_policy).


## Hand tracking

The optional native-room finger controls use @mediapipe/tasks-vision 1.3.0.
Bundled runtime notices are in public/hand/LICENSE and public/hand/NOTICE.
The versioned hand_landmarker.task model was obtained from Google's MediaPipe model
distribution at https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task.
Implementation reference https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web.
