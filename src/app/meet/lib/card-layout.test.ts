import { beforeEach, describe, expect, it } from "vitest";
import {
  baseCardWidth,
  displayCardSize,
  loadPreferredCardScale,
  resetPreferredCardScaleForTest,
  resizeFromSpan,
  responsiveCardMaxHeight,
  responsiveCardWidth,
  savePreferredCardScale,
  stepCardScaleDown,
  stepCardScaleUp,
} from "./card-layout";
import type { CardSpec } from "@stash/card-spec";
const card: CardSpec = {
  v: 1,
  id: "layout",
  revision: 1,
  title: "A thought",
  blocks: [{ kind: "text", paragraphs: ["Ready."] }],
};
describe("room card layout", () => {
  beforeEach(() => resetPreferredCardScaleForTest());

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
  it("steps card scale down notch by notch and only returns null below the smallest step", () => {
    expect(stepCardScaleDown(1.28)).toBe(1.14);
    expect(stepCardScaleDown(1.14)).toBe(1);
    expect(stepCardScaleDown(1)).toBe(0.86);
    expect(stepCardScaleDown(0.86)).toBe(0.74);
    expect(stepCardScaleDown(0.74)).toBe(0.62);
    expect(stepCardScaleDown(0.62)).toBeNull();
  });
  it("steps card scale up notch by notch and caps at the largest step", () => {
    expect(stepCardScaleUp(0.62)).toBe(0.74);
    expect(stepCardScaleUp(0.74)).toBe(0.86);
    expect(stepCardScaleUp(0.86)).toBe(1);
    expect(stepCardScaleUp(1)).toBe(1.14);
    expect(stepCardScaleUp(1.14)).toBe(1.28);
    expect(stepCardScaleUp(1.28)).toBe(1.28);
  });
  it("persists and clamps the preferred card scale across subsequent cards", () => {
    expect(loadPreferredCardScale()).toBe(1);
    savePreferredCardScale(0.74);
    expect(loadPreferredCardScale()).toBe(0.74);
    savePreferredCardScale(2.5);
    expect(loadPreferredCardScale()).toBe(1.28);
    savePreferredCardScale(0.2);
    expect(loadPreferredCardScale()).toBe(0.62);
  });
  it("scales card widths responsively across phone, tablet, laptop, and desktop", () => {
    const longCard: CardSpec = {
      ...card,
      blocks: [{ kind: "text", paragraphs: ["A".repeat(420)] }],
    };
    const phone = responsiveCardWidth(longCard, 390, 844, false, false);
    const tablet = responsiveCardWidth(longCard, 768, 1024, false, false);
    const laptop = responsiveCardWidth(longCard, 1280, 720, false, false);
    const desktop = responsiveCardWidth(longCard, 1440, 900, false, false);
    expect(phone).toBeLessThan(tablet);
    expect(tablet).toBeLessThan(laptop);
    expect(laptop).toBeLessThanOrEqual(desktop);
    expect(phone).toBeLessThanOrEqual(220);
    expect(responsiveCardWidth({ ...longCard, roomScale: 0.62 }, 1440, 900, false, false)).toBeLessThan(desktop);
    expect(responsiveCardWidth({ ...longCard, roomPresentation: "minimized" }, 1440, 900, false, false)).toBe(220);
    expect(responsiveCardWidth({ ...longCard, roomPresentation: "minimized" }, 390, 844, false, false)).toBe(203);
  });
  it("caps card height tightly on phones and short viewports", () => {
    expect(responsiveCardMaxHeight(390, 800, false)).toBe(368);
    expect(responsiveCardMaxHeight(390, 800, true)).toBe(496);
    expect(responsiveCardMaxHeight(1280, 720, false)).toBe(518);
    expect(responsiveCardMaxHeight(1280, 720, true)).toBe(562);
    expect(responsiveCardMaxHeight(1440, 900, false)).toBe(900);
    expect(responsiveCardMaxHeight(1440, 900, true)).toBe(884);
  });
  it("sizes chart cards according to chart type without exceeding the stage", () => {
    const horizontal = responsiveCardWidth(card, 1440, 900, true, false, "horizontal");
    const polar = responsiveCardWidth(card, 1440, 900, true, false, "radar");
    const composed = responsiveCardWidth(card, 1440, 900, true, false, "composed");
    expect(horizontal).toBeLessThan(polar);
    expect(polar).toBeLessThan(composed);
    expect(responsiveCardWidth(card, 320, 640, true, false, "composed")).toBeLessThanOrEqual(308);
  });
});
