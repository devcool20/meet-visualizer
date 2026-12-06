import type { CardSpec } from "@stash/card-spec";
export type RoomPlacement = { x: number; y: number };
export type CardUpdate = Partial<
  Pick<CardSpec, "roomPlacement" | "roomScale" | "roomPresentation" | "position">
>;
export const bound = (n: number) => Math.max(0, Math.min(1, n));
export const boundScale = (n: number) => Math.max(0.6, Math.min(3, n));
export const baseCardWidth = (available: number) =>
  Math.max(1, Math.min(200, Math.max(172, available * 0.45), available - 8));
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
  _height: number,
) {
  const presentation = card.roomPresentation ?? "normal";
  const cardWidth =
    presentation === "expanded"
      ? Math.min(285, width - 8)
      : presentation === "minimized"
        ? Math.min(180, width - 8)
        : Math.min(
            290,
            Math.max(126, baseCardWidth(width) * (card.roomScale ?? 1)),
            width - 8,
          );
  return {
    width: Math.max(1, cardWidth),
    height: undefined,
  };
}
