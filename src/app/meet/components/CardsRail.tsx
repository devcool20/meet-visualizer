import { useState } from "react";
import { ArrowUpRight, BookOpen, Loader2, Sparkles, X } from "lucide-react";
import { parseCardSpec, type CardSpec } from "@stash/card-spec";
import { useMeetingContext } from "../MeetingProvider";
import { RoomCard } from "./RoomCard";
import { roomSamples } from "./roomSamples";
export function CardsRail() {
  const ctx = useMeetingContext();
  const [tab, setTab] = useState<"stage" | "library" | "room">("stage"),
    [topic, setTopic] = useState("");
  const busy = ctx.stash.phase === "generating";
  function show(card: CardSpec) {
    ctx.stash.show(card);
    setTab("stage");
  }
  async function generate() {
    if (!topic.trim() || busy) return;
    await ctx.stash.generateFrom(topic.trim());
  }
  return (
    <div className="stash-tray">
      <div className="stash-tabs" role="group" aria-label="Card collections">
        {(["stage", "library", "room"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {key === "stage" ? "On stage" : key === "library" ? "Your library" : "In the room"}
          </button>
        ))}
      </div>
      <div className="stash-tray-body">
        {tab === "stage" && (
          <>
            <form
              className="stash-ask"
              onSubmit={(e) => {
                e.preventDefault();
                void generate();
              }}
            >
              <label htmlFor="stash-topic">
                <Sparkles />
                Bring a thought into view
              </label>
              <textarea
                id="stash-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                maxLength={220}
                placeholder="Ask a question or describe a topic…"
                rows={3}
              />
              <button type="submit" disabled={!topic.trim() || busy}>
                {busy ? <Loader2 className="animate-spin" /> : <ArrowUpRight />}
                {busy ? "Finding the useful part…" : "Create a card"}
              </button>
            </form>
            {ctx.stash.error && (
              <div className="flow-error" role="alert">
                {ctx.stash.error.message}
              </div>
            )}
            {ctx.stash.card ? (
              <section className="stash-current">
                <div>
                  <span>
                    <i />
                    Your shared card
                  </span>
                  <button type="button" onClick={ctx.dismissCard} aria-label="Take your card off stage">
                    <X />
                  </button>
                </div>
                <RoomCard card={ctx.stash.card} />
                <p>
                  Use the grip to move it, the corner to resize it, or enable finger controls on the stage.
                </p>
              </section>
            ) : (
              <div className="stash-empty">
                <BookOpen />
                <h3>A place for the useful part.</h3>
                <p>Ask for a card, choose one from your library, or start with a prepared example.</p>
              </div>
            )}
            <details className="stash-prepared">
              <summary>Try a prepared example</summary>
              {roomSamples().map((card) => (
                <button
                  type="button"
                  key={card.id}
                  aria-label={"Share " + card.title}
                  onClick={() => show(card)}
                >
                  <span>
                    {card.blocks.some((b) => b.kind === "image")
                      ? "Image + context"
                      : card.blocks[0].kind === "metric_row"
                        ? "Metric"
                        : "Note"}
                  </span>
                  <b>{card.title}</b>
                  <ArrowUpRight />
                </button>
              ))}
            </details>
          </>
        )}
        {tab === "library" && (
          <>
            <div className="stash-section-title">
              <h3>Ready when you need them.</h3>
              <p>Share a saved card directly into this conversation.</p>
            </div>
            {ctx.stash.library.length ? (
              ctx.stash.library.map((card) => (
                <button
                  type="button"
                  className="stash-library-card"
                  key={card.id}
                  onClick={() => show(card.spec)}
                >
                  <span>{card.title}</span>
                  <small>{card.spec.subtitle ?? "Saved card"}</small>
                  <ArrowUpRight />
                </button>
              ))
            ) : (
              <p className="stash-empty-text">Your saved cards will appear here.</p>
            )}
            {ctx.stash.libraryError && (
              <p role="status" className="stash-empty-text">
                {ctx.stash.libraryError}
              </p>
            )}
            <button className="stash-refresh" type="button" onClick={() => void ctx.stash.refreshLibrary()}>
              Refresh library
            </button>
          </>
        )}
        {tab === "room" && (
          <>
            <div className="stash-section-title">
              <h3>Shared in this room.</h3>
              <p>Open a card to look at it in more detail.</p>
            </div>
            {ctx.roomCards.map((entry) => {
              const parsed = parseCardSpec(entry.card);
              return parsed.ok ? (
                <details className="stash-room-card" key={entry.id}>
                  <summary>
                    <span>{entry.name}</span>
                    <b>{parsed.value.title}</b>
                  </summary>
                  <RoomCard card={parsed.value} />
                </details>
              ) : null;
            })}
            {!ctx.roomCards.length && (
              <p className="stash-empty-text">Shared cards will appear here as the conversation unfolds.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
