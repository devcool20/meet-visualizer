import { Choice } from "@/app/components/Choice";
import { LayoutGrid, List, Search } from "lucide-react";
import { Link } from "react-router";
/**
 * Cards library.
 *
 * Tiles now use the shared glass surface, one radius, and one badge treatment.
 * The two tile types that previously differed only by a hand-tuned border
 * alpha are now distinguished by an actual affordance: an accent rule on AI
 * cards.
 */
import { useEffect, useState } from "react";
import { CardPreview } from "@/app/components/CardPreview";
import { Layers } from "@/app/components/InkIcons";
import { Switch } from "@/app/components/ui/switch";
import { Button } from "@/app/components/ui/button";
import { useAuth } from "@/app/auth/AuthContext";
import { getDashboardApiClient, type ApiCard } from "@/lib/api";
import { listGeneratedCards, removeGeneratedCard, type RecentAiCard } from "@/lib/rehearsal";
import {
  Action,
  EmptyState,
  Pill,
  SkeletonRows,
  StatusMessage,
  Surface,
} from "@/app/components/primitives";
import { useActionFeedback } from "@/app/hooks/useActionFeedback";
import { PageHeader } from "./PageHeader";

const SOURCE_LABEL: Record<string, string> = {
  sample: "Sample",
  ai: "AI",
  notion: "Notion",
};

import { isAccountAuthEnabled } from "@/lib/env";

export default function CardsLibraryPage() {
  const { getAccessToken } = useAuth();
  const action = useActionFeedback();
  const [cards, setCards] = useState<ApiCard[] | null>(null);
  const [recentAiCards, setRecentAiCards] = useState<RecentAiCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setError(null);
    const api = getDashboardApiClient(getAccessToken);
    api
      .listCards()
      .then(setCards)
      .catch(() => setError("Could not load your cards. Check your connection and try again."));
    setRecentAiCards(listGeneratedCards());
  }, [getAccessToken, retry]);

  async function toggleEnabled(card: ApiCard) {
    await action.run(card.id, async () => {
      const api = getDashboardApiClient(getAccessToken);
      const updated = await api.updateCard(card.id, { enabled: !card.enabled });
      setCards((prev) => prev?.map((c) => c.id === updated.id ? updated : c) ?? null);
    }, "Could not update this card. Try again.");
  }

  async function saveToLibrary(aiCard: RecentAiCard) {
    await action.run(aiCard.id, async () => {
      const api = getDashboardApiClient(getAccessToken);
      const created = await api.createCard({ title: aiCard.title, spec: aiCard.spec as never, phrases: [], source: "ai", status: "draft", enabled: false });
      removeGeneratedCard(aiCard.id);
      setRecentAiCards(listGeneratedCards());
      setCards((prev) => prev ? [...prev, created] : [created]);
    }, "Could not save this card. Your generated card is still here; try again.");
  }

  function discardAiCard(aiCard: RecentAiCard) {
    removeGeneratedCard(aiCard.id);
    setRecentAiCards(listGeneratedCards());
  }

  const [query,setQuery] = useState("");
  const [list,setList] = useState(false);
  const [filter,setFilter] = useState("all");
  const match = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const visible = cards?.filter(card => match([card.title,...card.phrases].join(" ")) &&
    (filter === "all" || (filter === "enabled" && card.enabled) || filter === card.status));
  const recent = recentAiCards.filter(card => filter === "all" && match(card.title));
  const hasDrafts = cards?.some((c) => c.status === "draft") ?? false;

  return (
    <div className="space-y-7 card-library" data-list={list}>
      <PageHeader
        eyebrow="Library"
        title="Cards"
        description={isAccountAuthEnabled()
          ? "Every card Orumi can project on your feed. Toggle one on and it becomes matchable the moment you speak."
          : "Explore sample cards. Changes to this library last until you reload."}
        actions={
          hasDrafts ? (
            <Button asChild variant="outline">
              <Link to="/dashboard/review">Review drafts</Link>
            </Button>
          ) : undefined
        }
      />

      <div className="library-controls">
        <label><Search size={17}/><input type="search" aria-label="Search cards" placeholder="Search cards and phrases" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <Choice aria-label="Filter cards" value={filter} onValueChange={next =>setFilter(next)}>
          <option value="all">All cards</option><option value="enabled">Enabled</option><option value="draft">Drafts</option>
        </Choice>
        <button aria-label="Grid view" aria-pressed={!list} onClick={()=>setList(false)}><LayoutGrid size={17}/></button>
        <button aria-label="List view" aria-pressed={list} onClick={()=>setList(true)}><List size={17}/></button>
      </div>
      {cards?.length && !visible?.length && !recent.length ? <p role="status">No matching cards. Try another phrase or filter.</p> : null}
      {error && <StatusMessage tone="danger">{error} <button type="button" className="underline" onClick={() => setRetry((n) => n + 1)}>Try again</button></StatusMessage>}
      {action.error && <StatusMessage tone="danger">{action.error}</StatusMessage>}

      {/* Recent AI generations — a transient shelf above the permanent library. */}
      {recent.length > 0 && (
        <section aria-labelledby="recent-ai-heading" className="space-y-4">
          <h2 id="recent-ai-heading" className="eyebrow">
            Generated this session
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {recent.map((aiCard) => (
              <Surface
                key={aiCard.id}
                tone="brand"
               className="relative flex flex-col gap-4 overflow-hidden p-5"
              >
                <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-brand" />
                {list && <strong>{aiCard.title}</strong>}
                <div className="library-preview flex justify-center py-1">
                  <CardPreview spec={aiCard.spec as never} maxWidth={230} />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={action.pending !== null} onClick={() => saveToLibrary(aiCard)}>
                    {action.pending === aiCard.id ? "Saving…" : "Save to library"}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={action.pending !== null} onClick={() => discardAiCard(aiCard)}>
                    Discard
                  </Button>
                </div>
              </Surface>
            ))}
          </div>
        </section>
      )}

      {/* Library */}
      <section aria-labelledby="library-heading" className="space-y-5">
        <h2 id="library-heading" className="sr-only">
          Your cards
        </h2>

        {cards === null && !error && <SkeletonRows count={3} />}

        {cards !== null && cards.length === 0 && (
          <EmptyState
            icon={<Layers className="size-5" strokeWidth={1.7} />}
            title="No cards yet"
            description="Rehearse with a prompt and Orumi will draft your first card for you to review."
            action={<Action to="/rehearse" variant="primary">Create your first card</Action>}
          />
        )}

        {cards !== null && cards.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2">
            {visible?.map((card) => (
              <Surface key={card.id} className="flex flex-col gap-4 p-5" data-testid="card-tile">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={card.source === "ai" ? "brand" : "neutral"}>
                      {SOURCE_LABEL[card.source] ?? card.source}
                    </Pill>
                    {card.status === "draft" && <Pill tone="brand">Draft</Pill>}
                  </div>
                  <Switch
                    checked={card.enabled}
                    disabled={action.pending !== null}
                    onCheckedChange={() => toggleEnabled(card)}
                    aria-label={`Enable ${card.title}`}
                  />
                </div>

                {list && <strong>{card.title}</strong>}
                <div className="library-preview flex justify-center py-1">
                  <CardPreview spec={card.spec} maxWidth={252} />
                </div>

                {card.phrases.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {card.phrases.slice(0, 4).map((phrase) => (
                      <li
                        key={phrase}
                       className="rounded-full bg-accent px-2.5 py-1 text-xs text-muted-foreground"
                      >
                        &ldquo;{phrase}&rdquo;
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto">
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link to={`/dashboard/cards/${card.id}`}>Edit card</Link>
                  </Button>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
