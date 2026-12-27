import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CardSpec } from "@stash/card-spec";
import { MovableRoomCard } from "./RoomCard";
import {
  loadPreferredCardScale,
  resetPreferredCardScaleForTest,
  savePreferredCardScale,
  type CardUpdate,
} from "../lib/card-layout";

function makeCard(overrides?: Partial<CardSpec>): CardSpec {
  return {
    v: 1,
    id: "card-1",
    revision: 1,
    title: "Revenue trajectory",
    blocks: [{ kind: "text", paragraphs: ["Revenue grew 42% YoY across all segments."] }],
    roomPresentation: "normal",
    roomScale: 1,
    ...overrides,
  };
}

describe("MovableRoomCard resize and minimize controls", () => {
  beforeEach(() => {
    resetPreferredCardScaleForTest();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  it("shrinks step-by-step on single clicks and only minimizes below the minimum scale", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    let current = makeCard({ roomScale: 1 });
    const updates: CardUpdate[] = [];
    const render = () =>
      act(() =>
        root.render(
          <MovableRoomCard
            card={current}
            editable
            onUpdate={(patch) => {
              updates.push(patch);
              current = { ...current, ...patch };
              if (typeof patch.roomScale === "number") savePreferredCardScale(patch.roomScale);
              render();
            }}
          />,
        ),
      );
    try {
      render();
      const clickMinus = () =>
        act(() => {
          host
            .querySelector<HTMLButtonElement>('[aria-label="Decrease card size"]')!
            .dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        });

      clickMinus();
      expect(current).toMatchObject({ roomPresentation: "normal", roomScale: 0.86 });
      expect(loadPreferredCardScale()).toBe(0.86);

      clickMinus();
      expect(current).toMatchObject({ roomPresentation: "normal", roomScale: 0.74 });

      clickMinus();
      expect(current).toMatchObject({ roomPresentation: "normal", roomScale: 0.62 });

      clickMinus();
      expect(current).toMatchObject({ roomPresentation: "minimized", roomScale: 0.62 });
      expect(updates).toHaveLength(4);
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it("minimizes on double-click of decrease and restores the exact scale from before the double-click", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    let current = makeCard({ roomScale: 1.14 });
    const render = () =>
      act(() =>
        root.render(
          <MovableRoomCard
            card={current}
            editable
            onUpdate={(patch) => {
              current = { ...current, ...patch };
              if (typeof patch.roomScale === "number") savePreferredCardScale(patch.roomScale);
              render();
            }}
          />,
        ),
      );
    try {
      render();
      const minus = host.querySelector<HTMLButtonElement>('[aria-label="Decrease card size"]')!;
      act(() => {
        minus.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        minus.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
        minus.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      });
      expect(current).toMatchObject({ roomPresentation: "minimized", roomScale: 1.14 });
      expect(loadPreferredCardScale()).toBe(1.14);
      expect(host.querySelector("[data-collapsed]")?.getAttribute("data-collapsed")).toBe("true");
      expect(host.querySelector(".card-collapse-body")?.getAttribute("aria-hidden")).toBe("true");

      act(() => {
        host.querySelector<HTMLButtonElement>('[aria-label="Restore card"]')!.click();
      });
      expect(current).toMatchObject({ roomPresentation: "normal", roomScale: 1.14 });
      expect(host.querySelector(".card-collapse-body")?.getAttribute("aria-hidden")).toBe("false");
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it("minimizes and restores via the dedicated button without resetting scale", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    let current = makeCard({ roomScale: 0.74 });
    const render = () =>
      act(() =>
        root.render(
          <MovableRoomCard
            card={current}
            editable
            onUpdate={(patch) => {
              current = { ...current, ...patch };
              render();
            }}
          />,
        ),
      );
    try {
      render();
      act(() => {
        host.querySelector<HTMLButtonElement>('[aria-label="Minimize card"]')!.click();
      });
      expect(current).toMatchObject({ roomPresentation: "minimized", roomScale: 0.74 });

      act(() => {
        host.querySelector<HTMLButtonElement>('[aria-label="Restore card"]')!.click();
      });
      expect(current).toMatchObject({ roomPresentation: "normal", roomScale: 0.74 });
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});
