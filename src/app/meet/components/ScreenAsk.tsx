import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CardSpec } from '@stash/card-spec';
import { AnswerReveal } from '@/app/components/AnswerReveal';
import { vaultRequest, VaultRequestError, type AccessToken, type VaultAnswer, type VaultClientContext } from '@/lib/vaults';
import { gestureBounds, gestureFrameCrop, type ScreenPoint } from '../lib/screen-crop';
import { VaultAnswerView } from '@/app/dashboard/VaultAnswerView';
import './screen-ask.css';

export function ScreenAsk({ token, owner, seat, vaultId, documentId, sessionContext, recordAnswer }: {
  token: AccessToken; owner?: string; seat?: string | null; vaultId?: string; documentId?: string; sessionContext?: VaultClientContext; recordAnswer?: (answer: VaultAnswer, question: string) => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [answer, setAnswer] = useState<CardSpec>();
  const [error, setError] = useState('');
  const [armed, setArmed] = useState(false);
  const overlay = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!owner) return;
    let held = false;
    let pointer: { x: number; y: number } | undefined;
    let frame: HTMLCanvasElement | undefined;
    let points: ScreenPoint[] = [];
    let paint: number | undefined;
    function draw() {
      const canvas = overlay.current;
      const context = canvas?.getContext('2d');
      if (!canvas || !context || !frame) return;
      context.drawImage(frame, 0, 0);
      context.fillStyle = 'rgba(19, 13, 29, .38)';
      context.fillRect(0, 0, frame.width, frame.height);
      if (!points.length) return;
      const bounds = gestureBounds(frame.width, frame.height, points);
      if (!bounds) return;
      const { left, top, cropWidth, cropHeight } = bounds;
      const scale = canvas.getBoundingClientRect().width / canvas.width || 1;
      context.drawImage(frame, left, top, cropWidth, cropHeight, left, top, cropWidth, cropHeight);
      context.strokeStyle = '#e9dcff';
      context.lineWidth = 2 / scale;
      context.shadowColor = '#8450e7';
      context.shadowBlur = 5 / scale;
      context.strokeRect(left, top, cropWidth, cropHeight);
      context.shadowBlur = 0;
    }
    function addPoint(x: number, y: number) {
      if (!frame || !overlay.current) return;
      const box = overlay.current.getBoundingClientRect();
      const scale = Math.min(box.width / frame.width, box.height / frame.height);
      if (!scale) return;
      const point = { x: (x - box.left - (box.width - frame.width * scale) / 2) / scale,
        y: (y - box.top - (box.height - frame.height * scale) / 2) / scale };
      if (point.x < 0 || point.y < 0 || point.x >= frame.width || point.y >= frame.height) return;
      const previous = points.at(-1);
      if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) * scale < 1) return;
      points.push(point);
      paint ??= window.requestAnimationFrame(() => { paint = undefined; draw(); });
    }
    const move = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (held) addPoint(pointer.x, pointer.y);
    };
    const cancel = () => {
      if (paint !== undefined) window.cancelAnimationFrame(paint);
      paint = undefined;
      held = false;
      frame = undefined;
      points = [];
      setArmed(false);
    };
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
      if (event.code !== 'KeyQ' || !event.altKey || event.ctrlKey || event.metaKey || event.repeat || request.current) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      const video = anchor.current?.parentElement?.querySelector('video[data-shared-preview]');
      const canvas = overlay.current;
      if (!(video instanceof HTMLVideoElement) || video.readyState < 2 || !canvas) return;
      event.preventDefault();
      frame = document.createElement('canvas');
      frame.width = canvas.width = video.videoWidth;
      frame.height = canvas.height = video.videoHeight;
      frame.getContext('2d')?.drawImage(video, 0, 0);
      held = true;
      draw();
      if (pointer) addPoint(pointer.x, pointer.y);
      setArmed(true);
    };
    const capture = (event: KeyboardEvent) => {
      if (!held || event.code !== 'KeyQ') return;
      event.preventDefault();
      if (!points.length && pointer) addPoint(pointer.x, pointer.y);
      const crop = frame && gestureFrameCrop(frame, points);
      cancel();
      if (!crop) return;
      let image = '';
      for (const quality of [0.85, 0.72, 0.56, 0.42, 0.30]) {
        image = crop.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
        if (image && image.length <= 180_000) break;
      }
      if (!image || image.length > 180_000) {
        setError('This area is too detailed to send. Try pointing at a quieter part of the shared screen.');
        return;
      }
      const controller = new AbortController();
      request.current = controller;
      setPending(true);
      setAnswer(undefined);
      setError('');
      void vaultRequest<CardSpec>(token, '/meeting/screen-answer', {
        method: 'POST', signal: controller.signal,
        ...(seat && vaultId ? { headers: { 'x-stash-vault-seat': seat } } : {}),
        body: JSON.stringify({ image, vaultId, documentId: documentId || undefined, context: sessionContext }),
      }).then(card => {
        if (controller.signal.aborted) return;
        setAnswer(card);
        recordAnswer?.({ card, sources: [], answerMs: 0, retrievalMs: 0 }, 'What is in the selected part of the shared screen?');
      }).catch(cause => {
        if (controller.signal.aborted) return;
        if (cause instanceof VaultRequestError && cause.status === 404 && cause.message.startsWith('Vault request failed')) {
          setError('Screen Ask is unavailable on the current meeting server.');
        } else {
          setError(cause instanceof Error ? cause.message : 'Could not read the shared screen.');
        }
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
      if (paint !== undefined) window.cancelAnimationFrame(paint);
      request.current?.abort();
      request.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', capture);
      window.removeEventListener('blur', cancel);
    };
  }, [owner, token, seat, vaultId, documentId, recordAnswer]);

  const hasPanel = Boolean(pending || answer || error);
  useLayoutEffect(() => {
    const card = panel.current;
    const stage = card?.closest<HTMLElement>('.call-canvas');
    if (!card || !stage || !hasPanel) return;
    const reserve = () => {
      const bottom = card.getBoundingClientRect().bottom - stage.getBoundingClientRect().top;
      stage.style.setProperty('--screen-answer-bottom', Math.ceil(bottom + 12) + 'px');
    };
    reserve();
    const observer = new ResizeObserver(reserve);
    observer.observe(card);
    observer.observe(stage);
    return () => { observer.disconnect(); stage.style.removeProperty('--screen-answer-bottom'); };
  }, [hasPanel]);
  if (!owner) return null;
  return (
    <div ref={anchor} className="screen-ask">
      <canvas ref={overlay} className="screen-ask__selection" data-armed={armed} aria-hidden="true" />
      <kbd className="screen-ask__shortcut" aria-label="Hold Alt and Q to ask about the shared screen">Alt + Q</kbd>
      {(pending || answer || error) && (
        <div ref={panel} className="screen-ask__card" aria-live="polite" aria-busy={pending}>
          <AnswerReveal pending={pending} label="Reading the shared screen">
            {answer && <VaultAnswerView answer={{ card: answer, sources: [], answerMs: 0, retrievalMs: 0 }} compact />}
            {error && <p>{error}</p>}
          </AnswerReveal>
        </div>
      )}
    </div>
  );
}
