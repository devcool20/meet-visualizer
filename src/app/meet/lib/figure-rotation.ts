export type FigureRotation = [number, number, number, number];
type Point3 = [number, number, number];
export const frontRotation: FigureRotation = [0, 0, 0, 1];

export function turnFigure(
  [x, y, z, w]: FigureRotation,
  [a, b, c, d]: FigureRotation,
): FigureRotation {
  return [
    d * x + a * w + b * z - c * y,
    d * y - a * z + b * w + c * x,
    d * z + a * y - b * x + c * w,
    d * w - a * x - b * y - c * z,
  ];
}
export function surfacePoint(x: number, y: number, size: number): Point3 {
  const u = x / size,
    v = -y / size,
    r = u * u + v * v;
  const z = r < 0.5 ? Math.sqrt(1 - r) : 0.5 / Math.sqrt(r);
  const len = Math.hypot(u, v, z);
  return [u / len, v / len, z / len];
}
export function rollFigure(
  rotation: FigureRotation,
  a: Point3,
  b: Point3,
): FigureRotation {
  const product: FigureRotation = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
    1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  ];
  const length = Math.hypot(...product);
  if (length < 0.00001) return rotation;
  return turnFigure(rotation, product.map((x) => x / length) as FigureRotation);
}

/** Screen space angles cross the ±π branch during a turn. */
export function twistFigure(
  rotation: FigureRotation,
  screenAngle: number,
): FigureRotation {
  return turnFigure(rotation, [
    0,
    0,
    -Math.sin(screenAngle / 2),
    Math.cos(screenAngle / 2),
  ]);
}
