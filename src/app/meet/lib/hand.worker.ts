import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

let detector: HandLandmarker | null = null;
self.onmessage = async (event: MessageEvent) => {
  const data = event.data;
  try {
    if (data.type === "init") {
      const files = await FilesetResolver.forVisionTasks(data.base + "/hand", true);
      detector = await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: data.base + "/hand/hand_landmarker.task", delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 2,
      });
      self.postMessage({ type: "ready" });
    } else if (data.type === "frame" && detector) {
      try {
        const result = detector.detectForVideo(data.image, data.time);
        self.postMessage({ type: "hand", hands: result.landmarks });
      } finally {
        data.image.close();
      }
    }
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "Hand tracking failed.",
    });
  }
};
