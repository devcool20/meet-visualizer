import { describe, expect, it } from "vitest";
import { baseCardWidth, displayCardSize, resizeFromSpan } from "./card-layout";
import type { CardSpec } from "@stash/card-spec";
const card: CardSpec = {
  v: 1,
  id: "layout",
  revision: 1,
  title: "A thought",
  blocks: [{ kind: "text", paragraphs: ["Ready."] }],
};
describe("room card layout", () => {
  it("resizes in proportion to the distance between two pinched hands", () => {
    expect(resizeFromSpan(0.2, 0.3, 1)).toBeCloseTo(1.2);
    expect(resizeFromSpan(0.2, 0.1, 1)).toBeCloseTo(0.82);
    expect(resizeFromSpan(0.1, 0.9, 1)).toBe(1.2);
  });
  it("keeps all card sizes within a narrow stage", () => {
    for (const roomPresentation of ["normal", "minimized", "expanded"] as const) {
      const result = displayCardSize({ ...card, roomPresentation, roomScale: 3 }, 230, 160);
      expect(result.width).toBeLessThanOrEqual(222);
      if (result.height) expect(result.height).toBeLessThanOrEqual(152);
    }
  });
  it("retains normal size for old cards and a larger reading surface when expanded", () => {
    expect(displayCardSize(card, 1200, 600).width).toBe(baseCardWidth(1200));
    expect(displayCardSize({ ...card, roomPresentation: "expanded" }, 1200, 600)).toEqual({
      width: 238,
      height: undefined,
    });
  });
  it("sizes the same expanded card smaller on a tablet", () => {
    const expanded = { ...card, roomPresentation: "expanded" as const };
    expect(displayCardSize(expanded, 768, 640).width).toBeLessThan(displayCardSize(expanded, 1440, 760).width);
  });
  it("keeps a shrunk phone card compact and readable", () => {
    expect(displayCardSize({ ...card, roomScale: 0.6 }, 280, 350).width).toBeCloseTo(116.44);
  });
});
