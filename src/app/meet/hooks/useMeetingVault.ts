import { expandQuestion } from '@/lib/vaultGlossary';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVaultChartPreference } from '@/lib/useVaultChartPreference';
import { clampCardScale, loadPreferredCardScale, savePreferredCardScale, type CardUpdate } from '../lib/card-layout';
import { recentVaults, rememberVaults, askVault, VaultRequestError, vaultRequest, type AccessToken, type PriorMeetingSummary, type Vault, type VaultAnswer, type VaultClientContext, type VaultDocument, type VaultPartial, type VaultProgress } from '@/lib/vaults';

export function useMeetingVault(seat: string | null, owner: string | undefined, token: AccessToken, sessionContext?: VaultClientContext) {
  const [requested, setRequested] = useState<string | null>(null);
  const [directory,setDirectory] = useState<{owner:string; items:Vault[]; error?:string}>();
  const [reload,setReload] = useState(0);
  const listing = directory?.owner === owner ? directory : undefined;
  useEffect(() => {
    setRequested(null);
    const items = owner && recentVaults(owner);
    setDirectory(owner && items ? {owner,items} : undefined);
  }, [owner]);
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void vaultRequest<Vault[]>(token, "", {signal:controller.signal}).then(items => {
      if (!controller.signal.aborted) { rememberVaults(owner, items); setDirectory({owner,items}); }
    }).catch(err => {
      if (!controller.signal.aborted) setDirectory(previous => ({
        owner, items: previous?.owner === owner ? previous.items : [],
        error: err instanceof Error ? err.message : "Could not load vaults."
      }));
    });
    return () => controller.abort();
  }, [owner,token,reload]);
  useEffect(() => {
    if (!owner) return;
    const refresh = () => setReload(n => n+1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [owner]);
  const [target,setTarget] = useState<string | null>(null);
  const identity = seat && owner ? seat + ':' + owner : null;
  const [state, setState] = useState<{ identity: string; vault: Vault | null; question?: string; answer?: VaultAnswer }>();
  const [savedAnswers, setSavedAnswers] = useState<{ identity: string; vaultId?: string; question: string; answer: VaultAnswer }[]>([]);
  const archive = useRef(new Map<string, { at: number; askedAt?: number; topic: string; card: VaultAnswer['card'];
    visualization?: VaultAnswer['visualization']; companion?: VaultAnswer['companion']; sources: VaultAnswer['sources'] }>());
  const [chartPreference,setChartPreference] = useVaultChartPreference(owner);
  const chartPreferenceRef = useRef(chartPreference);
  chartPreferenceRef.current = chartPreference;
  const [vocabulary, setVocabulary] = useState<{ scope: string; terms: string[] }>();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  const activeIdentity = useRef(identity);
  activeIdentity.current = identity;
  const selected = identity && state?.identity === identity ? state.vault : null;
  const recordAnswer = useCallback((answer: VaultAnswer, question: string, askedAt?: number) => {
    if (!identity) return;
    if (!archive.current.has(answer.card.id)) archive.current.set(answer.card.id, {
      at: Date.now(), askedAt, topic: question, card: answer.card, visualization: answer.visualization,
      companion: answer.companion, sources: answer.sources,
    });
    setSavedAnswers(previous => [{ identity, vaultId: selected?.id, question, answer },
      ...previous.filter(entry => entry.identity === identity && entry.answer.card.id !== answer.card.id)].slice(0, 50));
  }, [identity, selected?.id]);
  const changing = !!identity && pending === identity;
  const answer = identity && state?.identity === identity ? state.answer : undefined;
  useEffect(() => {
    if (!selected || !identity) return;
    const abort = new AbortController();
    void vaultRequest<{ terms: string[] }>(token, '/' + selected.id + '/speech-context', { signal: abort.signal })
      .then(result => { if (!abort.signal.aborted) setVocabulary({ scope: identity + '/' + selected.id, terms: result.terms }); }).catch(() => {});
    return () => abort.abort();
  }, [selected, identity, token]);

  useEffect(() => {
    generation.current++;
    setState(undefined);
    setPending(null);
    setError(undefined);
  }, [identity]);

  async function select(vaultId: string | null) {
    if (!seat || !identity || changing) return;
    setTarget(vaultId);
    if (vaultId) setRequested(vaultId);
    const revision = ++generation.current;
    setPending(identity);
    setError(undefined);
    setState(value => value ? { ...value, answer: undefined } : value);
    try {
      const vault = await vaultRequest<Vault | null>(token, '/meeting/selection', {
        method: 'PUT', headers: { 'x-stash-vault-seat': seat }, body: JSON.stringify({ vaultId }),
      });
      if (generation.current === revision && activeIdentity.current === identity) {
        if (vaultId && !vault) throw new Error("Vault unavailable. Choose another vault or public answers.");
        setRequested(vault?.id ?? null);
        setState({ identity, vault });
      }
    } catch (err) {
      if (generation.current === revision) setError((err as Error).message);
    } finally {
      if (generation.current === revision) setPending(null);
    }
  }

  // Preserve a pending selection through connection loss.
  useEffect(() => {
    if (identity && requested) void select(requested);
  }, [identity]);

  const lastPlacement = useRef<CardUpdate["roomPlacement"]>(undefined);
  useEffect(()=>{lastPlacement.current=undefined;},[identity]);
  const sessionContextRef = useRef(sessionContext);
  sessionContextRef.current = sessionContext;
  const pendingPaint = useRef<{id:string;start:number}>();
  useEffect(() => {
    const timing = pendingPaint.current;
    if (!timing || answer?.card.id !== timing.id || typeof requestAnimationFrame !== 'function') return;
    const frame = requestAnimationFrame(() => {
      if (pendingPaint.current !== timing) return;
      pendingPaint.current = undefined;
      const outcome = answer.card.kindHint === 'clarify' ? 'clarification' :
        answer.sources.length ? 'answer' : 'unverified';
      performance.measure('orumi.vault.' + outcome, {start:timing.start,detail:{
        retrievalMs:answer.retrievalMs,engineMs:answer.answerMs,chart:!!answer.visualization,
      }});
    });
    return () => cancelAnimationFrame(frame);
  }, [answer]);
  const [documentList, setDocumentList] = useState<{ vaultId: string; items: VaultDocument[] }>();
  const [priorMemory, setPriorMemory] = useState<{ vaultId: string; items: PriorMeetingSummary[] }>();
  const [progress, setProgress] = useState<VaultProgress>();
  const [partial, setPartial] = useState<VaultPartial>();
  const [documentFocus, setDocumentFocus] = useState<{ vaultId: string; id: string }>();
  const focusId = documentFocus && documentFocus.vaultId === selected?.id ? documentFocus.id : '';
  const focusVaultId = selected?.id;
  useEffect(() => {
    if (!focusVaultId) return;
    const abort = new AbortController();
    void vaultRequest<VaultDocument[]>(token, `/${focusVaultId}/documents`, { signal: abort.signal })
      .then(items => { if (!abort.signal.aborted) setDocumentList({ vaultId: focusVaultId, items }); })
      .catch(() => { if (!abort.signal.aborted) setDocumentList(undefined); });
    void vaultRequest<{ items: PriorMeetingSummary[] }>(token, `/${focusVaultId}/memory`, { signal: abort.signal })
      .then(res => { if (!abort.signal.aborted) setPriorMemory({ vaultId: focusVaultId, items: res.items ?? [] }); })
      .catch(() => { if (!abort.signal.aborted) setPriorMemory(undefined); });
    return () => abort.abort();
  }, [focusVaultId, token]);
  const privateAsk = useMemo(() => requested || selected || changing ? async (text: string, signal: AbortSignal) => {
    if (!seat || !identity || !selected || selected.id !== requested || changing || activeIdentity.current !== identity) throw new Error('Wait for the vault selection to finish.');
    const revision = generation.current;
    const start = performance.now();
    const askedAt = Date.now();
    setProgress(undefined);
    setPartial(undefined);
    const ask = () => askVault(token, selected.id, expandQuestion(owner,selected.id,text), {
      seat,
      signal,
      chartPreference: chartPreferenceRef.current,
      context: sessionContextRef.current,
      documentIds: focusId ? [focusId] : undefined,
      onProgress: stage => {
        if (!signal.aborted && generation.current === revision && activeIdentity.current === identity) {
          setProgress(stage);
          if (stage === 'recovering') setPartial(undefined);
        }
      },
      onPartial: draft => {
        if (!signal.aborted && generation.current === revision && activeIdentity.current === identity) setPartial(draft);
      },
    });
    const result = await ask().catch(async err => {
      const current = () => !signal.aborted && generation.current === revision && activeIdentity.current === identity;
      if (!current() || !(err instanceof VaultRequestError)) throw err;
      if (err.status === 409 && err.message.startsWith("Select your vault again")) {
        // The server lost the seat binding. Reauthorize this exact vault once.
        const restored = await vaultRequest<Vault>(token, "/meeting/selection", {
          method:"PUT", signal, headers:{"x-stash-vault-seat":seat}, body:JSON.stringify({vaultId:selected.id}),
        });
        if (restored?.id !== selected.id) throw err;
      } else if ([502,503,504].includes(err.status) && performance.now() - start < 700) {
        await new Promise(resolve => setTimeout(resolve, 120));
      } else throw err;
      if (!current()) throw err;
      return ask();
    }).finally(() => {
      if (generation.current === revision && activeIdentity.current === identity) setPartial(undefined);
    });
    if (!signal.aborted && generation.current === revision && activeIdentity.current === identity) {
      pendingPaint.current = { id:result.card.id,start };
      const savedScale = loadPreferredCardScale();
      const saved = { ...result, card: { ...result.card, position: 'left' as const, roomPlacement: lastPlacement.current ?? { x: .03, y: .24 }, roomScale: savedScale } };
      recordAnswer(saved, text, askedAt);
      setState(current => current?.identity === identity && current.vault?.id === selected.id ? { ...current, question:text.replace(/\b(draw|show|plot)(?:\s+\1)+\b/gi,'$1'), answer: { ...result, card: { ...result.card, position: 'left', roomPlacement: lastPlacement.current ?? { x: .03, y: .24 }, roomScale: savedScale, roomPresentation: 'normal' } } } : current);
    }
  } : undefined, [requested, selected, changing, token, seat, identity, owner, focusId, recordAnswer]);

  return {
    recordAnswer, archiveCards: archive.current,
    savedAnswers: savedAnswers.filter(entry => entry.identity === identity && entry.vaultId === selected?.id),
    pendingPlacement: lastPlacement.current ?? { x: .03, y: .24 },
    listing, refresh: () => setReload(n=>n+1), target,
    token, owner, seat, requested, setRequested, chartPreference, setChartPreference,
    speechTerms: selected && vocabulary?.scope === identity + '/' + selected.id ? vocabulary.terms : [],
    enabled: !!identity, selected, changing, error, answer, question:answer ? state?.question : undefined, select, privateAsk,
    progress, partial, priorMeetings: selected && priorMemory?.vaultId === selected.id ? priorMemory.items : [],
    focusId, documents: documentList?.vaultId === selected?.id ? documentList?.items ?? [] : [],
    focusDocument: (id: string) => {
      if (!selected) return;
      generation.current++;
      setDocumentFocus({ vaultId: selected.id, id });
      setState(value => value ? { ...value, answer: undefined, question: undefined } : value);
    },
    scope: identity ? identity + '/' + (changing ? 'changing' : selected?.id ?? 'public') + '/' + focusId : '',
    updateCard: (patch: CardUpdate) => {
      if ("roomPlacement" in patch) lastPlacement.current = patch.roomPlacement;
      if ("roomScale" in patch && typeof patch.roomScale === 'number') savePreferredCardScale(clampCardScale(patch.roomScale));
      setState(value => value?.answer ? { ...value, answer: { ...value.answer, card: { ...value.answer.card, ...patch, revision: value.answer.card.revision + 1 } } } : value);
    },
    clearAnswer: () => setState(value => value ? { ...value, answer: undefined } : value),
  };
}
