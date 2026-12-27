import { useMemo } from "react";
import { parseCardSpec } from "@stash/card-spec";
import { VaultAnswerView } from "@/app/dashboard/VaultAnswerView";
import { vaultProgressLabel } from '@/lib/vaults';
import { useMeetingContext } from "../MeetingProvider";
import { CardLayer, type StageCard } from "./CardLayer";

export function NativeCardLayer({ drawingDock }: { drawingDock: HTMLDivElement | null }) {
  const ctx = useMeetingContext();
  const cards = useMemo(() => {
    const latest = new Map<string, StageCard>();
    for (const entry of ctx.roomCards) {
      if (entry.id === ctx.selfId) continue;
      const parsed = parseCardSpec(entry.card);
      if (parsed.ok) {
        const viz = entry.visualization;
        latest.set(entry.id, {
          card: parsed.value,
          ...(viz ? { visualization: viz } : {}),
          ...(entry.companion ? { companion: entry.companion } : {}),
          ownerId: entry.id,
          ownerName: entry.name,
          prompt: entry.topic,
          isSelf: false,
          ...(viz || parsed.value.blocks.some(block => block.kind === 'bullets')
            ? {
                renderContent: (collapsed) => (
                  <VaultAnswerView
                    question={entry.topic}
                    answer={{
                      card: parsed.value,
                      visualization: viz,
                      companion: entry.companion,
                      sources: [],
                      retrievalMs: 0,
                      answerMs: 0,
                    }}
                    compact
                    collapsed={collapsed}
                  />
                ),
              }
            : {}),
        });
      }
    }
    if (ctx.stash.phase === 'generating') {
      latest.set(ctx.selfId ?? 'self', {
        card: { v: 1, id: 'local-answer-pending', revision: 1, title: ctx.vault.progress ? vaultProgressLabel[ctx.vault.progress] : 'Preparing the answer', blocks: [], visibility: 'private', ...(ctx.vault.selected ? { position: 'left', roomPlacement: ctx.vault.pendingPlacement ?? { x: .03, y: .24 } } : {}) },
        ownerId: ctx.selfId ?? 'self', ownerName: ctx.displayName, isSelf: true, pending: true, fixedAnswerAnchor: !!ctx.vault.selected,
      });
    } else if (ctx.vault.answer) {
      const answer = ctx.vault.answer;
      latest.set(ctx.selfId ?? "self", { card: answer.card, visualization: answer.visualization, companion: answer.companion, ownerId: ctx.selfId ?? "self", ownerName: ctx.displayName, isSelf: true, fixedAnswerAnchor: true,
        renderContent: collapsed => <VaultAnswerView question={ctx.vault.question} answer={answer} compact collapsed={collapsed} feedbackToken={ctx.vault.token} /> });
    } else if (!ctx.vault.selected && ctx.stash.card)
      latest.set(ctx.selfId ?? "self", {
        card: ctx.stash.card,
        ownerId: ctx.selfId ?? "self",
        ownerName: ctx.displayName,
        isSelf: true,
        prompt: ctx.stash.cardTopic,
      });
    // Keep the host first and other presenters stable across drag updates.
    const order = [ctx.hostId, ...Array.from(latest.keys()).sort()];
    return [...latest.values()].sort((a, b) => {
      if (!ctx.canPresent && a.isSelf !== b.isSelf) return a.isSelf ? 1 : -1;
      return order.indexOf(a.ownerId) - order.indexOf(b.ownerId);
    });
  }, [ctx.hostId, ctx.canPresent, ctx.roomCards, ctx.selfId, ctx.stash.card, ctx.stash.cardTopic, ctx.stash.phase, ctx.displayName, ctx.vault.answer, ctx.vault.question, ctx.vault.selected, ctx.vault.token, ctx.vault.progress, ctx.vault.pendingPlacement]);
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
      onInsightUpdate={ctx.vault.selected ? ctx.vault.updateCard : ctx.stash.updateOnAir}
    />
  );
}
