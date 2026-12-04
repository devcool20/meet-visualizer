import { describe, expect, it } from "vitest";
import { pinchRatio } from "./useHandPlacement";
describe("pinch geometry", () => {
  it("compares fingertips against palm size so distance from the camera does not change a grab", () => {
    const hand = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
    hand[9] = { x: 0, y: 0.4 };
    hand[4] = { x: 0.2, y: 0.2 };
    hand[8] = { x: 0.22, y: 0.2 };
    expect(pinchRatio(hand)).toBeCloseTo(0.05);
    const distant = hand.map((p) => ({ x: p.x * 0.3, y: p.y * 0.3 }));
    expect(pinchRatio(distant)).toBeCloseTo(pinchRatio(hand));
    hand[8] = { x: 0.5, y: 0.2 };
    expect(pinchRatio(hand)).toBeGreaterThan(0.42);
  });
});
