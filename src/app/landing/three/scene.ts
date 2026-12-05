import * as T from "three";
import { buildRig, type Subject } from "./rigs";

type View = {
  host: HTMLSpanElement;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  camera: T.OrthographicCamera;
  scene: T.Scene;
  rig: ReturnType<typeof buildRig>;
  subject: Subject;
  width: number;
  height: number;
  visible: boolean;
  dirty: boolean;
  time: number;
  running: () => boolean;
};
const views = new Set<View>();
let renderer: T.WebGLRenderer | undefined,
  request = 0,
  last = 0,
  failed = false;
function schedule() {
  if (!request && views.size && !document.hidden)
    request = requestAnimationFrame(draw);
}
function draw(now: number) {
  request = 0;
  if (document.hidden || !renderer) return;
  const elapsed = last ? Math.min((now - last) / 1000, 0.06) : 0;
  if (last && now - last < 29) {
    schedule();
    return;
  }
  last = now;
  let animate = false;
  for (const v of views) {
    const moving = v.visible && v.running();
    animate ||= moving;
    if (!v.width || !v.height || (!v.dirty && !moving)) continue;
    v.dirty = false;
    if (moving) v.time += elapsed;
    v.rig.animate(v.time);
    const ratio = Math.min(devicePixelRatio || 1, 1.6);
    const w = Math.max(1, Math.round(v.width * ratio)),
      h = Math.max(1, Math.round(v.height * ratio));
    if (renderer.domElement.width !== w || renderer.domElement.height !== h)
      renderer.setSize(w, h, false);
    if (v.canvas.width !== w || v.canvas.height !== h) {
      v.canvas.width = w;
      v.canvas.height = h;
    }
    const aspect = w / h;
    const subjectWidth =
      v.subject === "courier"
        ? 2.48
        : v.subject === "horn"
          ? 3.25
          : v.subject === "trail"
            ? 3.6
            : 3.08;
    const half = Math.max(
      v.subject === "courier" ? 1.01 : v.subject === "horn" ? 1.11 : 1.15,
      subjectWidth / (2 * aspect),
    );
    v.camera.left = -half * aspect;
    v.camera.right = half * aspect;
    v.camera.top = half;
    v.camera.bottom = -half;
    v.camera.updateProjectionMatrix();
    renderer.render(v.scene, v.camera);
    v.context.clearRect(0, 0, w, h);
    v.context.drawImage(renderer.domElement, 0, 0);
    if (v.rig.signalOut) {
      const point = v.rig.signalOut
        .getWorldPosition(new T.Vector3())
        .project(v.camera);
      v.host.style.setProperty("--bell-x", (1 + point.x) * 50 + "%");
      v.host.style.setProperty("--bell-y", (1 - point.y) * 50 + "%");
    }
    if (v.rig.beak) {
      const point = v.rig.beak
        .getWorldPosition(new T.Vector3())
        .project(v.camera);
      v.host.style.setProperty(
        "--beak-x",
        (((1 + point.x) * v.width) / 2).toFixed(2),
      );
      v.host.style.setProperty(
        "--beak-y",
        (((1 - point.y) * v.height) / 2).toFixed(2),
      );
    }
    v.host.dataset.rendered = "true";
  }
  if (animate) schedule();
}
export function attachScene(
  host: HTMLSpanElement,
  canvas: HTMLCanvasElement,
  subject: Subject,
  running: () => boolean,
) {
  if (failed) return;
  if (!renderer) {
    try {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      renderer.setClearColor(0, 0);
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      renderer.domElement.addEventListener("webglcontextlost", () => {
        failed = true;
        cancelAnimationFrame(request);
        request = 0;
        for (const view of views) delete view.host.dataset.rendered;
      });
    } catch {
      failed = true;
      return;
    }
  }
  const context = canvas.getContext("2d");
  if (!context) return;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 30),
    rig = buildRig(subject);
  camera.position.set(subject === "monkey" ? 0.15 : 0, 0.73, 5.7);
  camera.lookAt(
    subject === "horn" ? -0.07 : subject === "courier" ? -0.06 : 0,
    subject === "horn" ? -0.12 : -0.04,
    0,
  );
  const key = new T.DirectionalLight("#fff1d9", 2.8);
  key.position.set(-3, 5, 4);
  const rim = new T.DirectionalLight("#d9c5fb", 1.1);
  rim.position.set(3, 2, -4);
  scene.add(
    rig.object,
    new T.HemisphereLight("#fff8e7", "#877297", 1.45),
    key,
    rim,
  );
  const view: View = {
    host,
    canvas,
    context,
    camera,
    scene,
    rig,
    subject,
    width: 0,
    height: 0,
    visible: false,
    dirty: true,
    time: 0.13,
    running,
  };
  views.add(view);
  const resize = new ResizeObserver(([entry]) => {
    view.width = entry.contentRect.width;
    view.height = entry.contentRect.height;
    view.dirty = true;
    schedule();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    view.visible = entry.isIntersecting;
    schedule();
  });
  resize.observe(host);
  visibility.observe(host);
  document.addEventListener("visibilitychange", schedule);
  schedule();
  return {
    refresh() {
      view.dirty = true;
      schedule();
    },
    dispose() {
      views.delete(view);
      resize.disconnect();
      visibility.disconnect();
      if (!views.size)
        document.removeEventListener("visibilitychange", schedule);
      delete host.dataset.rendered;
      const geometries = new Set<T.BufferGeometry>(),
        materials = new Set<T.Material>();
      rig.object.traverse((o) => {
        if (o instanceof T.Mesh) {
          geometries.add(o.geometry);
          materials.add(o.material);
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
