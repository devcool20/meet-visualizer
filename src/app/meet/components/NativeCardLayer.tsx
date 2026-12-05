import { useMemo } from "react";
import { parseCardSpec } from "@stash/card-spec";
import { useMeetingContext } from "../MeetingProvider";
import { CardLayer, type StageCard } from "./CardLayer";

export function NativeCardLayer() {
  const ctx = useMeetingContext();
  const cards = useMemo(() => {
    const latest = new Map<string, StageCard>();
    for (const entry of ctx.roomCards) {
      if (entry.id === ctx.selfId) continue;
      const parsed = parseCardSpec(entry.card);
      if (parsed.ok)
        latest.set(entry.id, { card: parsed.value, ownerId: entry.id, ownerName: entry.name, isSelf: false });
    }
    if (ctx.stash.card)
      latest.set(ctx.selfId ?? "self", {
        card: ctx.stash.card,
        ownerId: ctx.selfId ?? "self",
        ownerName: ctx.displayName,
        isSelf: true,
      });
    return [...latest.values()];
  }, [ctx.roomCards, ctx.selfId, ctx.stash.card, ctx.displayName]);
  return (
    <CardLayer
      cards={cards}
      camera={ctx.preview}
      handsEnabled={ctx.media.camOn}
      publishSketch={ctx.publishSketch}
      seatId={ctx.selfId}
      sharedSketch={Object.entries(ctx.sketches).filter(([id])=>id!==ctx.selfId).at(-1)?.[1]}
      onUpdate={(patch) => {
        if (ctx.stash.card)
          ctx.stash.show(
            { ...ctx.stash.card, ...patch, revision: ctx.stash.card.revision + 1 },
            ctx.stash.lastPrompt ?? undefined,
          );
      }}
    />
  );
}
