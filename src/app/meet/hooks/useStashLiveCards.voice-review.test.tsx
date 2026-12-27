import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useStashLiveCards, type SpeechRecognitionLike, type SpeechRecognitionResultEventLike, type UseStashLiveCardsResult } from './useStashLiveCards';
vi.mock('@/lib/api', () => ({ getApiClient: () => ({ listCards: async () => [], generateCard: async () => ({
  card: { v: 1, id: 'local', revision: 1, visibility: 'room', title: 'Result', blocks: [{ kind: 'text', paragraphs: ['Answer'] }] }
}) }), ApiError: class extends Error {} }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('reviews a cleaned final voice transcript and sends only the edited question', async () => {
  let recognizer!: FakeSpeech; let state!: UseStashLiveCardsResult;
  class FakeSpeech extends EventTarget implements SpeechRecognitionLike {
    continuous = false; interimResults = false; lang = '';
    onresult: SpeechRecognitionLike['onresult'] = null;
    onerror: SpeechRecognitionLike['onerror'] = null;
    onend: SpeechRecognitionLike['onend'] = null;
    onstart: SpeechRecognitionLike['onstart'] = null;
    constructor() { super(); recognizer = this; }
    start() { this.onstart?.(); } stop() {} abort() {}
  }
  const privateAsk = vi.fn(async () => {});
  const onBroadcast = vi.fn();
  const options = { getAccessToken: async () => null, onBroadcast, onCleared: vi.fn(),
    settings: { reducedMotion:true, position:'auto' as const, autoDismissMs:10000 }, active:true, roomCode:'test',
    privateScope:'owner/vault', privateAsk, RecognitionCtor:FakeSpeech, speechTerms:['Q3','Gross Profit'] };
  function Harness() { state = useStashLiveCards(options); return null; }
  const container = document.createElement('div'); const root = createRoot(container);
  await act(async () => root.render(<Harness />));
  await act(async () => state.startListening());
  await act(async () => {
    recognizer.onresult?.({ results: [{ isFinal:true, length:2,
      0:{transcript:'Show QT performance',confidence:.7}, 1:{transcript:'Show queue three performance',confidence:.68} }] } as unknown as SpeechRecognitionResultEventLike);
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"Shift",code:"ShiftLeft",ctrlKey:true}));
    window.dispatchEvent(new KeyboardEvent("keyup",{key:"Shift",code:"ShiftLeft",ctrlKey:true}));
  });
  expect(state.voiceDraft).toBe('Show Q3 performance');
  expect(privateAsk).not.toHaveBeenCalled();
  await act(async () => { await state.generateFrom('Show Q3 2021 losses'); });
  expect(privateAsk).toHaveBeenCalledWith('Show Q3 2021 losses', expect.any(AbortSignal));
  expect(state.voiceDraft).toBeNull(); expect(onBroadcast).not.toHaveBeenCalled();
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"Shift",code:"ShiftLeft"}));
  });
  expect(state.phase).toBe('listening');
  expect(privateAsk).toHaveBeenCalledTimes(1);
  await act(async () => {
    recognizer.onresult?.({results:[{isFinal:true,length:1,0:{transcript:"Show Q1 profit",confidence:1}}]} as unknown as SpeechRecognitionResultEventLike);
    window.dispatchEvent(new KeyboardEvent("keyup",{key:"Shift",code:"ShiftLeft"}));
  });
  expect(state.voiceDraft).toBeNull();
  expect(privateAsk).toHaveBeenCalledTimes(2);
  expect(onBroadcast).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('keeps a guest answer local through promotion and only shares new answers', async () => {
  let state!: UseStashLiveCardsResult;
  const onBroadcast = vi.fn();
  const getAccessToken = async () => 'test';
  function Harness({ canPresent }: { canPresent: boolean }) {
    state = useStashLiveCards({ canPresent, active: true, roomCode: 'test', onBroadcast,
      getAccessToken, onCleared: vi.fn(),
      settings: { reducedMotion: true, position: 'auto', autoDismissMs: 10000 } });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Harness canPresent={false} />));
  await act(async () => { await state.generateFrom('Explain a rainbow'); });
  expect(state.card?.visibility).toBe('private');
  await act(async () => root.render(<Harness canPresent />));
  act(() => state.updateOnAir({ roomPlacement: { x: 1, y: 0 } }));
  expect(onBroadcast).not.toHaveBeenCalled();
  await act(async () => { await state.generateFrom('Explain the ocean'); });
  expect(onBroadcast).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
});
