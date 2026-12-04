import type { CardSpec } from "@stash/card-spec";
export type RoomPlacement = { x: number; y: number };
export type CardUpdate = Partial<Pick<CardSpec, "roomPlacement" | "roomScale" | "roomPresentation">>;
export const bound = (n: number) => Math.max(0, Math.min(1, n));
export const boundScale = (n: number) => Math.max(0.6, Math.min(3, n));
export const baseCardWidth = (available: number) =>
  Math.max(1, Math.min(340, Math.max(220, available * 0.32), available - 8));
export function resizeFromSpan(initial: number, current: number, scale: number): number {
  return boundScale((scale * current) / Math.max(0.03, initial));
}
export function displayCardSize(card: CardSpec, width: number, height: number) {
  const presentation = card.roomPresentation ?? "normal";
  const cardWidth =
    presentation === "expanded"
      ? Math.min(960, width - 8)
      : presentation === "minimized"
        ? Math.min(250, width - 8)
        : Math.min(Math.max(196, baseCardWidth(width) * (card.roomScale ?? 1)), width - 8);
  return {
    width: Math.max(1, cardWidth),
    height: presentation === "expanded" ? Math.max(60, height - 8) : undefined,
  };
}
