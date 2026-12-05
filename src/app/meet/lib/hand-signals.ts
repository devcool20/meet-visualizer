import type { RoomPlacement } from "./card-layout";

export function handSignals(points: RoomPlacement[]) {
  const distance = (a: number, b: number) =>
    Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
  const palm = Math.max(0.01, distance(0, 9));
  const curl = (tip: number, joint: number) =>
    distance(0, tip) < distance(0, joint) * 1.14;
  return {
    middleContact: distance(4, 12) / palm,
    indexContact: distance(4, 8) / palm,
    closedPalm:
      [8, 12, 16, 20].every((tip) => curl(tip, tip - 2)) &&
      distance(0, 8) < palm * 1.17,
  };
}
