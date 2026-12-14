import { useMemo } from "react";
import { parseCardSpec } from "@stash/card-spec";
import { VaultAnswerView } from "@/app/dashboard/VaultAnswerView";
import { useMeetingContext } from "../MeetingProvider";
import { CardLayer, type StageCard } from "./CardLayer";

export function NativeCardLayer({ drawingDock }: { drawingDock: HTMLDivElement | null }) {
  const ctx = useMeetingContext();
  const cards = useMemo(() => {
    const latest = new Map<string, StageCard>();
    for (const entry of ctx.roomCards) {
      if (entry.id === ctx.selfId) continue;
      const parsed = parseCardSpec(entry.card);
      if (parsed.ok)
        latest.set(entry.id, { card: parsed.value, ownerId: entry.id, ownerName: entry.name, prompt: entry.topic, isSelf: false });
    }
    if (ctx.vault.answer) {
      const answer = ctx.vault.answer;
      latest.set(ctx.selfId ?? "self", { card: answer.card, visualization: answer.visualization, companion: answer.companion, ownerId: ctx.selfId ?? "self", ownerName: ctx.displayName, isSelf: true,
        renderContent: collapsed => <VaultAnswerView question={ctx.vault.question} answer={answer} compact collapsed={collapsed} /> });
    } else if (!ctx.vault.selected && ctx.stash.card)
      latest.set(ctx.selfId ?? "self", {
        card: ctx.stash.card,
        ownerId: ctx.selfId ?? "self",
        ownerName: ctx.displayName,
        isSelf: true,
        prompt: ctx.stash.cardTopic,
      });
    return [...latest.values()];
  }, [ctx.roomCards, ctx.selfId, ctx.stash.card, ctx.stash.cardTopic, ctx.displayName, ctx.vault.answer, ctx.vault.question, ctx.vault.selected]);
  return (
    <CardLayer
      cards={cards}
      drawingDock={drawingDock}
      camera={ctx.preview}
      handsEnabled={ctx.media.camOn}
      publishSketch={ctx.publishSketch}
      onDismiss={ctx.vault.selected ? ctx.vault.clearAnswer : ctx.stash.dismiss}
      seatId={ctx.selfId}
      sharedSketch={Object.entries(ctx.sketches).filter(([id])=>id!==ctx.selfId).at(-1)?.[1]}
      onUpdate={ctx.vault.selected ? ctx.vault.updateCard : ctx.stash.updateOnAir}
    />
  );
}
