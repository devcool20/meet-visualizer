import type { RoomPlacement } from "./card-layout";

type Landmark = RoomPlacement & { z?: number };

export function indexExtension(points: Landmark[]) {
  const distance = (a: number, b: number) => Math.hypot(
    points[a].x - points[b].x, points[a].y - points[b].y,
    (points[a].z ?? 0) - (points[b].z ?? 0),
  );
  const extension = (base: number) => {
    const bones = distance(base, base + 1) + distance(base + 1, base + 2) + distance(base + 2, base + 3);
    return bones > 0.0001 ? distance(base, base + 3) / bones : 0;
  };
  const index = extension(5);
  if (!index) return null;
  const spreadPalm = [9, 13, 17].every(base => extension(base) > 0.90);
  return spreadPalm ? 0 : index;
}

export function handSignals(points: Landmark[]) {
  const distance = (a: number, b: number) =>
    Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y, (points[a].z ?? 0) - (points[b].z ?? 0));
  const palm = Math.max(0.01, distance(0, 9));
  const curl = (tip: number, joint: number) =>
    distance(0, tip) < distance(0, joint) * 1.14;
  const fingers = [8, 12, 16, 20];
  const curled = fingers.filter(tip => curl(tip, tip - 2)).length;
  const width = distance(4, 20) / palm;
  return {
    open: curled <= 1 && width > 1.15,
    spread: curled <= 1 && width > 1.38,
    gathered: width < 1.04 && distance(4, 8) / palm < 0.62,
    middleContact: distance(4, 12) / palm,
    indexContact: distance(4, 8) / palm,
    relaxedFist: curled >= 2 && curl(8, 6) && distance(0, 8) < palm * 1.48,
    closedPalm:
      curled >= 3 && curl(8, 6) && distance(0, 8) < palm * 1.37,
  };
}
