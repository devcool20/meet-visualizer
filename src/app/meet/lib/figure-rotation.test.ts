import { describe, it, expect } from "vitest";
import {
  frontRotation,
  rollFigure,
  surfacePoint,
  turnFigure,
} from "./figure-rotation";

describe("meeting figure rotation", () => {
  it("follows a circular grip without jumps and retains a unit quaternion", () => {
    let rotation = frontRotation;
    let previous = surfacePoint(100, 0, 48);
    let furthest = 0;
    for (let step = 1; step <= 72; step++) {
      const angle = (step * Math.PI) / 36;
      const point = surfacePoint(
        100 * Math.cos(angle),
        100 * Math.sin(angle),
        48,
      );
      const next = rollFigure(rotation, previous, point);
      expect(Math.hypot(...next)).toBeCloseTo(1, 8);
      expect(Math.hypot(...next.map((v, i) => v - rotation[i]))).toBeLessThan(
        0.1,
      );
      furthest = Math.max(furthest, Math.abs(next[2]));
      rotation = next;
      previous = point;
    }
    expect(furthest).toBeGreaterThan(0.9);
  });
  it("can complete a full turn with repeated grips or the Turn button", () => {
    let rotation = frontRotation;
    for (let i = 0; i < 8; i++)
      rotation = turnFigure(rotation, [
        0,
        Math.sin(Math.PI / 8),
        0,
        Math.cos(Math.PI / 8),
      ]);
    expect(Math.abs(rotation[3])).toBeCloseTo(1);
    expect(Math.hypot(...rotation.slice(0, 3))).toBeCloseTo(0);
  });
});
