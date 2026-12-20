import { ChevronRight, Layers } from 'lucide-react';
import { parseCardSpec } from '@stash/card-spec';
import { VaultAnswerView } from '@/app/dashboard/VaultAnswerView';
import { useMeetingContext } from '../MeetingProvider';
import { RoomCard } from './RoomCard';
import './meeting-cards.css';

export function CardsRail() {
  const { stash, vault, roomCards, selfId } = useMeetingContext();
  const room = roomCards.flatMap(entry => {
    const parsed = parseCardSpec(entry.card);
    return parsed.ok && entry.id !== selfId ? [{ entry, card: parsed.value }] : [];
  });
  const roomIds = new Set(room.map(({ card }) => card.id));
  const prior = stash.savedCards.filter(card => !roomIds.has(card.id) && card.id !== stash.card?.id);
  const hasCards = vault.savedAnswers.length || stash.card || room.length || prior.length || stash.library.length;
  return (
    <div className="meeting-cards">
      {!hasCards && <p><Layers size={16} /> Answers from this meeting will appear here.</p>}
      {vault.savedAnswers.map(({ answer, question }) => (
        <details key={answer.card.id}>
          <summary><ChevronRight size={15} /><span>{answer.card.title}</span></summary>
          <VaultAnswerView answer={answer} question={question} compact feedbackToken={vault.token} />
        </details>
      ))}
      {stash.card && <details>
        <summary><ChevronRight size={15} /><span>{stash.card.title}</span></summary>
        <RoomCard card={stash.card} />
      </details>}
      {prior.map(card => (
        <details key={card.id}>
          <summary><ChevronRight size={15} /><span>{card.title}</span></summary>
          <RoomCard card={card} />
        </details>
      ))}
      {room.map(({ entry, card }) => (
        <details key={card.id}>
          <summary><ChevronRight size={15} /><span>{card.title}</span><small>{entry.name}</small></summary>
          <VaultAnswerView answer={{ card, visualization: entry.visualization, companion: entry.companion,
            sources: [], retrievalMs: 0, answerMs: 0 }} question={entry.topic} compact />
        </details>
      ))}
      {!!stash.library.length && <section aria-label="Your library">
        <h3>Your library</h3>
        {stash.library.map(card => (
          <details key={card.id}>
            <summary><ChevronRight size={15} /><span>{card.title}</span></summary>
            <RoomCard card={card.spec} />
          </details>
        ))}
      </section>}
    </div>
  );
}
