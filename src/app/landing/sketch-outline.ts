export type SketchPoint = [number, number];
export const ellipseOutline = (rx = 70, ry = 70): SketchPoint[] =>
  Array.from({ length: 80 }, (_, i) => [
    120 + rx * Math.cos((i * Math.PI) / 40),
    120 + ry * Math.sin((i * Math.PI) / 40),
  ]);
export const blockOutline: SketchPoint[] = [
  [48, 60],
  [192, 60],
  [192, 180],
  [48, 180],
];
function distance(p: SketchPoint, a: SketchPoint, b: SketchPoint) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function simplify(points: SketchPoint[], tolerance: number): SketchPoint[] {
  if (points.length < 3) return points;
  let far = 0,
    index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distance(points[i], points[0], points.at(-1)!);
    if (d > far) {
      far = d;
      index = i;
    }
  }
  if (far <= tolerance) return [points[0], points.at(-1)!];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}
function cross(a: SketchPoint, b: SketchPoint, c: SketchPoint) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
export function prepareOutline(raw: SketchPoint[]): { points: SketchPoint[]; label: string } {
  if (raw.length < 4) throw new Error("Draw a continuous outline with a little more room inside.");
  const trace = raw.filter((p, i) => i === 0 || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 1);
  const xs = trace.map((p) => p[0]),
    ys = trace.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  if (Math.min(w, h) < 12) throw new Error("Give the outline both width and height.");
  if (Math.hypot(trace[0][0]-trace.at(-1)![0], trace[0][1]-trace.at(-1)![1]) > Math.max(w,h)*.35)
    throw new Error("Bring the line back to its starting point to close your shape.");
  const clean = simplify([...trace, trace[0]], Math.max(1.7, Math.max(w, h) * 0.012)).slice(0, -1);
  for (let i = 0; i < clean.length; i++)
    for (let j = i + 2; j < clean.length; j++) {
      if (i === 0 && j === clean.length - 1) continue;
      const a = clean[i],
        b = clean[(i + 1) % clean.length],
        c = clean[j],
        d = clean[(j + 1) % clean.length];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0)
        throw new Error("This outline crosses itself. Try one loop with no crossing lines.");
    }
  const area = Math.abs(
    clean.reduce((sum, p, i) => {
      const q = clean[(i + 1) % clean.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2,
  );
  if (area < w * h * 0.12 || clean.length < 3)
    throw new Error("Close a single outline with some space inside.");
  const edgeError = trace.reduce((sum,p)=>sum+Math.min(Math.abs(p[0]-x),Math.abs(p[0]-x-w),Math.abs(p[1]-y),Math.abs(p[1]-y-h)),0)/trace.length;
  if (edgeError < Math.min(w,h)*.045) {
    const sx=78*w/Math.max(w,h), sy=78*h/Math.max(w,h);
    return {points:[[120-sx,120-sy],[120+sx,120-sy],[120+sx,120+sy],[120-sx,120+sy]],label:"Straightened rectangular outline"};
  }
  // Snap only contours that already follow an ellipse, preserving their aspect ratio.
  const radial = trace.map((p) => Math.hypot((p[0] - x - w / 2) / (w / 2), (p[1] - y - h / 2) / (h / 2)));
  const ellipseError = radial.reduce((s, n) => s + Math.abs(n - 1), 0) / radial.length;
  if (
    ellipseError < 0.08 &&
    Math.hypot(trace[0][0] - trace.at(-1)![0], trace[0][1] - trace.at(-1)![1]) < Math.max(w, h) * 0.22
  ) {
    return {
      points: ellipseOutline((78 * w) / Math.max(w, h), (78 * h) / Math.max(w, h)),
      label: "Smoothed curved outline",
    };
  }
  const scale = 156 / Math.max(w, h);
  return {
    points: clean.map((p) => [120 + (p[0] - x - w / 2) * scale, 120 + (p[1] - y - h / 2) * scale]),
    label: "Your outline, cleaned",
  };
}
