import { useEffect, useRef, useState } from 'react';
import type { CardSpec } from '@stash/card-spec';
import { AnswerReveal } from '@/app/components/AnswerReveal';
import { vaultRequest, type AccessToken } from '@/lib/vaults';
import { sharedFrameCrop } from '../lib/screen-crop';
import { RoomCard } from './RoomCard';
import './screen-ask.css';

export function ScreenAsk({ token, owner }: { token: AccessToken; owner?: string }) {
  const anchor = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [answer, setAnswer] = useState<CardSpec>();
  const [error, setError] = useState('');
  const [armed, setArmed] = useState(false);
  const trail = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!owner) return;
    let held = false;
    let pointer: { x: number; y: number } | undefined;
    const move = (event: PointerEvent) => {
      const current = { x: event.clientX, y: event.clientY };
      if (held && trail.current) {
        const box = anchor.current?.getBoundingClientRect();
        if (box) {
          const angle = pointer ? Math.atan2(current.y - pointer.y, current.x - pointer.x) : 0;
          trail.current.style.transform = `translate(${current.x - box.left}px, ${current.y - box.top}px) rotate(${angle}rad)`;
        }
      }
      pointer = current;
    };
    const cancel = () => { held = false; setArmed(false); };
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
      if (event.code !== 'KeyQ' || !event.altKey || event.ctrlKey || event.metaKey || event.repeat || request.current) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      event.preventDefault();
      held = true;
      setArmed(true);
    };
    const capture = (event: KeyboardEvent) => {
      if (!held || event.code !== 'KeyQ') return;
      event.preventDefault();
      cancel();
      const video = anchor.current?.parentElement?.querySelector('video[data-shared-preview]');
      if (!(video instanceof HTMLVideoElement) || !pointer) return;
      const crop = sharedFrameCrop(video, pointer.x, pointer.y);
      if (!crop) return;
      let image = '';
      for (const quality of [0.8, 0.64, 0.48, 0.32]) {
        image = crop.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
        if (image && image.length <= 90_000) break;
      }
      if (!image || image.length > 90_000) {
        setError('This area is too detailed to send. Try pointing at a quieter part of the shared screen.');
        return;
      }
      const controller = new AbortController();
      request.current = controller;
      setPending(true);
      setAnswer(undefined);
      setError('');
      void vaultRequest<CardSpec>(token, '/meeting/screen-answer', {
        method: 'POST', signal: controller.signal, body: JSON.stringify({ image }),
      }).then(setAnswer).catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not read the shared screen.');
      }).finally(() => {
        if (request.current !== controller) return;
        request.current = null;
        setPending(false);
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', capture);
    window.addEventListener('blur', cancel);
    return () => {
      request.current?.abort();
      request.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', capture);
      window.removeEventListener('blur', cancel);
    };
  }, [owner, token]);

  if (!owner) return null;
  return (
    <div ref={anchor} className="screen-ask">
      <span ref={trail} className="screen-ask__trail" data-armed={armed} aria-hidden="true" />
      <kbd className="screen-ask__shortcut" aria-label="Hold Alt and Q to ask about the shared screen">Alt + Q</kbd>
      {(pending || answer || error) && (
        <div className="screen-ask__card" aria-live="polite" aria-busy={pending}>
          <AnswerReveal pending={pending} label="Reading the shared screen">
            {answer && <RoomCard card={answer} />}
            {error && <p>{error}</p>}
          </AnswerReveal>
        </div>
      )}
    </div>
  );
}
