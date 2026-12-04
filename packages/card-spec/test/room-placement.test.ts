import { describe, expect, it } from "vitest";
import { parseCardSpec } from "../src/index";
const base = {
  v: 1,
  id: "placement",
  revision: 1,
  title: "Build",
  blocks: [{ kind: "text", paragraphs: ["Ready."] }],
};
describe("native room placement", () => {
  it("round trips normalized placement without changing existing cards", () => {
    const legacy = parseCardSpec(base);
    expect(legacy.ok).toBe(true);
    const result = parseCardSpec({ ...base, roomPlacement: { x: 0.24, y: 0.8 } });
    expect(result.ok && result.value.roomPlacement).toEqual({ x: 0.24, y: 0.8 });
  });
  it.each([
    { x: -0.1, y: 0 },
    { x: 0, y: 1.01 },
    { x: Infinity, y: 0 },
    { x: 0, y: NaN },
  ])("rejects out-of-stage coordinates %j", (placement) => {
    expect(parseCardSpec({ ...base, roomPlacement: placement }).ok).toBe(false);
  });
});

describe("shared card size and presentation", () => {
  it("preserves size and minimized state across validation", () => {
    const result = parseCardSpec({ ...base, roomScale: 1.6, roomPresentation: "minimized" });
    expect(result.ok && result.value.roomScale).toBe(1.6);
    expect(result.ok && result.value.roomPresentation).toBe("minimized");
  });
  it.each([0, 0.1, 3.1, NaN, Infinity])("rejects invalid card scale %s", (roomScale) => {
    expect(parseCardSpec({ ...base, roomScale }).ok).toBe(false);
  });
  it("rejects unsupported presentation states", () => {
    expect(parseCardSpec({ ...base, roomPresentation: "hidden" }).ok).toBe(false);
  });
});
