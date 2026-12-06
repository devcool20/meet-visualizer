import {
  FaceDetector,
  FilesetResolver,
  GestureRecognizer,
} from "@mediapipe/tasks-vision";

let hands: GestureRecognizer | null = null;
let face: FaceDetector | null = null;
self.onmessage = async ({ data }: MessageEvent) => {
  try {
    if (data.type === "init") {
      const assets = data.base + "/hand";
      const files = await FilesetResolver.forVisionTasks(assets, true);
      if (data.face)
        face = await FaceDetector.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: assets + "/blaze_face_short_range.tflite",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
        });
      else
        hands = await GestureRecognizer.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: assets + "/gesture_recognizer.task",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.36,
          minHandPresenceConfidence: 0.38,
          minTrackingConfidence: 0.35,
        });
      self.postMessage({ type: "ready" });
    } else if (data.type === "frame") {
      const image: ImageBitmap = data.image;
      try {
        if (face) {
          const boxes = face
            .detectForVideo(image, data.time)
            .detections.flatMap(({ boundingBox: b }) =>
              b
                ? [
                    {
                      x: b.originX / image.width,
                      y: b.originY / image.height,
                      w: b.width / image.width,
                      h: b.height / image.height,
                    },
                  ]
                : [],
            );
          self.postMessage({ type: "faces", boxes });
        } else if (hands) {
          const result = hands.recognizeForVideo(image, data.time);
          self.postMessage({
            type: "hand",
            hands: result.landmarks,
            world: result.worldLandmarks,
            gestures: result.gestures.map((gesture) => gesture[0]),
            labels: result.handedness.map((side) => side[0]?.categoryName),
          });
        }
      } finally {
        image.close();
      }
    }
  } catch (error) {
    self.postMessage({
      type: "error",
      message:
        error instanceof Error ? error.message : "Camera tracking failed.",
    });
  }
};
