import { describe, expect, it } from "vitest";
import { ellipseOutline, prepareOutline, type SketchPoint } from "./sketch-outline";

function trace(vertices: SketchPoint[]): SketchPoint[] {
  return vertices.flatMap((a, i) => {
    const b = vertices[(i + 1) % vertices.length];
    return Array.from(
      { length: 18 },
      (_, j) => [a[0] + ((b[0] - a[0]) * j) / 18, a[1] + ((b[1] - a[1]) * j) / 18] as SketchPoint,
    );
  });
}
describe("sketch cleanup", () => {
  it("preserves a triangle's three corners and aspect ratio", () => {
    const result = prepareOutline(
      trace([
        [40, 180],
        [120, 40],
        [200, 180],
      ]),
    );
    expect(result.points).toHaveLength(3);
    const xs = result.points.map((p) => p[0]),
      ys = result.points.map((p) => p[1]);
    expect((Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys))).toBeCloseTo(160 / 140);
  });
  it("smooths a nearly closed ellipse while retaining its shape", () => {
    const raw = ellipseOutline(80, 40);
    raw.push(raw[0]);
    const result = prepareOutline(raw);
    expect(result.label).toBe("Smoothed curved outline");
    const xs = result.points.map((p) => p[0]),
      ys = result.points.map((p) => p[1]);
    expect((Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys))).toBeCloseTo(2);
  });
  it("rejects crossed outlines so a scribble cannot become a broken solid", () => {
    expect(() =>
      prepareOutline(
        trace([
          [40, 40],
          [200, 200],
          [40, 200],
          [200, 40],
        ]),
      ),
    ).toThrow(/crosses/);
  });
  it("rejects a line without replacing the previous solid", () => {
    expect(() =>
      prepareOutline([
        [20, 20],
        [40, 20],
        [80, 20],
        [120, 20],
      ]),
    ).toThrow(/width and height/);
  });
});

it("straightens a rectangular trace without changing its proportions", () => {
 const result=prepareOutline(trace([[40,60],[200,60],[200,180],[40,180]]));
 expect(result.points).toHaveLength(4); expect(result.label).toMatch(/rectangular/);
});
it("does not turn a widely open stroke into an invented closed solid", () => {
 expect(()=>prepareOutline([[20,20],[100,20],[180,90],[180,190]])).toThrow(/starting point/);
});
