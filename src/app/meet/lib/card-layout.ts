import type { CardSpec, VaultChartType } from "@stash/card-spec";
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
export const CARD_SCALE_STEPS = [0.62, 0.74, 0.86, 1, 1.14, 1.28] as const;
export const clampCardScale = (n: number) =>
  Math.max(CARD_SCALE_STEPS[0], Math.min(CARD_SCALE_STEPS[CARD_SCALE_STEPS.length - 1], Number.isFinite(n) ? n : 1));

export function stepCardScaleDown(current: number): number | null {
  const c = clampCardScale(current);
  for (let i = CARD_SCALE_STEPS.length - 1; i >= 0; i--) {
    if (CARD_SCALE_STEPS[i] < c - 0.02) return CARD_SCALE_STEPS[i];
  }
  return null;
}

export function stepCardScaleUp(current: number): number {
  const c = clampCardScale(current);
  for (const step of CARD_SCALE_STEPS) {
    if (step > c + 0.02) return step;
  }
  return CARD_SCALE_STEPS[CARD_SCALE_STEPS.length - 1];
}

const CARD_SCALE_STORAGE_KEY = "orumi.cardScale.v1";
let memoryCardScale: number | undefined;

export function loadPreferredCardScale(): number {
  if (memoryCardScale !== undefined) return memoryCardScale;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CARD_SCALE_STORAGE_KEY) : null;
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0.6 && parsed <= 3) {
        memoryCardScale = clampCardScale(parsed);
        return memoryCardScale;
      }
    }
  } catch { /* storage unavailable */ }
  return 1;
}

export function savePreferredCardScale(scale: number): void {
  if (!Number.isFinite(scale)) return;
  const clamped = clampCardScale(scale);
  memoryCardScale = clamped;
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(CARD_SCALE_STORAGE_KEY, String(clamped));
  } catch { /* storage unavailable */ }
}

export function resetPreferredCardScaleForTest(): void {
  memoryCardScale = undefined;
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(CARD_SCALE_STORAGE_KEY);
  } catch { /* ignore */ }
}

export function responsiveCardWidth(
  card: CardSpec,
  stageWidth: number,
  _stageHeight: number,
  hasChart: boolean,
  paired: boolean,
  chartType?: VaultChartType,
): number {
  const safeW = Math.max(1, stageWidth);
  const maxAllowed = Math.max(120, safeW - 12);
  const presentation = card.roomPresentation ?? "normal";
  if (presentation === "minimized") {
    const pill = Math.max(156, Math.min(220, Math.round(safeW * 0.52)));
    return Math.min(maxAllowed, pill);
  }
  const isPolar = chartType === "radar" || chartType === "radial" || chartType === "donut" || chartType === "pie";
  const isWidePlot = chartType === "composed" || chartType === "line" || chartType === "area" || chartType === "bar";
  const textLen = card.blocks.reduce(
    (n, block) =>
      n + (block.kind === "text" ? block.paragraphs.join(" ").length : block.kind === "bullets" ? block.items.join(" ").length : 0),
    card.title.length,
  );
  let base: number;
  if (safeW < 520) {
    // 6.5" phones: keep cards sleek so they don't cover the caller's face while keeping plots readable.
    base = hasChart
      ? Math.min(safeW - 20, Math.max(isPolar || isWidePlot ? 212 : 196, Math.round(safeW * (isPolar ? 0.72 : 0.68))))
      : Math.min(safeW - 20, Math.max(168, Math.round(safeW * 0.56)));
  } else if (safeW < 920) {
    // 7" tablets / split windows.
    base = hasChart
      ? Math.min(isWidePlot ? 316 : isPolar ? 302 : 288, Math.max(220, Math.round(safeW * 0.41)))
      : Math.min(244, Math.max(176, Math.round(safeW * 0.33)));
  } else if (safeW < 1380) {
    // 14" laptops: give EvilCharts clean breathing room for ticks & polar rings.
    base = hasChart
      ? Math.min(isWidePlot ? 336 : isPolar ? 320 : 308, Math.round(safeW * 0.29))
      : Math.min(264, 185 + textLen * 0.26);
  } else {
    // Large desktops.
    base = hasChart ? (isWidePlot ? 364 : isPolar ? 344 : 328) : Math.min(286, 190 + textLen * 0.32);
  }
  const scale = presentation === "expanded" ? Math.max(1.14, clampCardScale(card.roomScale ?? 1)) : clampCardScale(card.roomScale ?? 1);
  const raw = Math.min(maxAllowed, Math.max(Math.min(128, maxAllowed), base * scale));
  if (paired && presentation !== "expanded") {
    return Math.min(raw, Math.max(120, Math.floor((safeW - 18) / 2)));
  }
  return Math.round(raw);
}

export function responsiveCardMaxHeight(stageWidth: number, stageHeight: number, hasChart: boolean): number | undefined {
  if (stageHeight <= 1) return undefined;
  const ceiling = hasChart ? Math.max(140, stageHeight - 16) : stageHeight;
  if (stageWidth < 650 || stageHeight < 560) {
    return Math.min(ceiling, Math.max(140, Math.round(stageHeight * (hasChart ? 0.62 : 0.46))));
  }
  if (stageHeight < 820) {
    return Math.min(ceiling, Math.max(210, Math.round(stageHeight * (hasChart ? 0.78 : 0.72))));
  }
  return ceiling;
}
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
