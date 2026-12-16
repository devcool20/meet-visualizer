import type { CardSpec } from "@stash/card-spec";
export type RoomPlacement = { x: number; y: number };
export type CardUpdate = Partial<
  Pick<
    CardSpec,
    | "roomPlacement"
    | "roomScale"
    | "roomPresentation"
    | "position"
    | "insightPlacement"
    | "insightScale"
    | "insightPresentation"
    | "insightHidden"
  >
>;
export const bound = (n: number) => Math.max(0, Math.min(1, n));
export const boundScale = (n: number) => Math.max(0.82, Math.min(1.2, n));
export const baseCardWidth = (width: number, height = Infinity) =>
  Math.max(1, Math.min(200, Math.max(142, Math.min(190,width * .32), width * 0.185), Math.max(142, height * 0.42), width - 8));
export function resizeFromSpan(
  initial: number,
  current: number,
  scale: number,
): number {
  return boundScale((scale * current) / Math.max(0.03, initial));
}
export function displayCardSize(
  card: CardSpec,
  width: number,
  height: number,
) {
  const presentation = card.roomPresentation ?? "normal";
  const comparison = card.blocks.filter(block => block.kind === 'bar_chart').length === 2;
  const base = comparison ? Math.min(282, Math.max(142, (width - 24) / 2)) : baseCardWidth(width, height);
  const scale = presentation === "expanded" ? 1.19
    : presentation === "minimized" ? 0.86 : boundScale(card.roomScale ?? 1);
  return {
    width: Math.max(1, Math.min(width - 8, base * scale)),
    height: undefined,
  };
}
