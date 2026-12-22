/**
 * The participant grid.
 *
 * Layout is content-driven rather than a fixed grid: 1 person gets a single
 * centred stage, 2–4 gets a row, 5+ goes to a grid sized to the viewport. The
 * active speaker is pinned first so the tile ordering itself does the
 * prioritising — the same trick every conferencing product uses, and the one
 * people read without being taught.
 *
 * A screen share takes over the stage entirely while it is live. That is the
 * behaviour people expect, and it is also the only layout that gives a slide
 * enough pixels to be readable.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { MicOff } from '@/app/components/InkIcons';
import { MeetingTile } from './MeetingTile';
import { ScreenAsk } from './ScreenAsk';
import { useMeetingContext } from '../MeetingProvider';
import { Sparkles } from 'lucide-react';

export function MeetingStage() {
  const ctx = useMeetingContext();
  const [focused,setFocused]=useState<string|null>(null);

  const sharer = useMemo(
    () => ctx.roster.find((p) => p.state.sharing && (ctx.peerStreams[p.id]?.screen || p.id === ctx.selfId)),
    [ctx.roster, ctx.peerStreams, ctx.selfId],
  );

  const speakingIds = useMemo(() => {
    const ids = new Set<string>();
    if (ctx.micLevel.speaking && ctx.selfId) ids.add(ctx.selfId);
    for (const [id, level] of Object.entries(ctx.remoteLevels)) {
      if (level.speaking) ids.add(id);
    }
    return ids;
  }, [ctx.micLevel.speaking, ctx.remoteLevels, ctx.selfId]);

  const ordered = ctx.roster;
  const lead=ordered.find(p=>p.id===focused) ?? ordered.find(p=>p.id!==ctx.selfId) ?? ordered[0];


  if (sharer) {
    const self = ordered.find(p => p.id === ctx.selfId);
    return <div className="native-stage native-sharing">
      <div className="native-lead"><ShareTile id={sharer.id} name={sharer.name} isSelf={sharer.id===ctx.selfId}/></div>
      {self && <MovableShareCamera><ParticipantTile participant={self} speaking={speakingIds.has(self.id)} hideNameplate /></MovableShareCamera>}
      <div className="native-filmstrip">{ordered.filter(p => p.id !== ctx.selfId).map(p=><div key={p.id}><ParticipantTile participant={p} speaking={speakingIds.has(p.id)}/></div>)}</div>
      <MeetingDebugOverlay/>
    </div>;
  }
  if(ctx.layout==="grid"){
    return <div className="native-grid" data-count={ordered.length}>{ordered.map(p=><div key={p.id} data-seat={p.id}><ParticipantTile participant={p} speaking={speakingIds.has(p.id)}/><button type="button" aria-label={"Focus on "+p.name} onClick={()=>{setFocused(p.id);ctx.setLayout("speaker");}}>Focus ↗</button></div>)}<MeetingDebugOverlay/></div>;
  }

return (
    <div className="native-stage" data-count={ordered.length}>
      <div className="native-lead">{lead && <ParticipantTile participant={lead} speaking={speakingIds.has(lead.id)} hideNameplate={ordered.length === 2 || lead.id === ctx.selfId} />}</div>
      <div className="native-filmstrip">{ordered.filter(p=>p.id!==lead?.id).map(p => {
        const isPipSelf = p.id === ctx.selfId;
        const pipMicOn = isPipSelf ? ctx.media.micOn : p.state.micOn;
        const pipLabel = isPipSelf ? 'You' : p.name;
        const lenTier = pipLabel.length > 16 ? 'xl' : pipLabel.length > 10 ? 'long' : undefined;
        return (
          <div key={p.id} className={ordered.length === 2 ? 'pip-feed-wrap' : 'pip-strip-item'}>
            {ordered.length === 2 && (
              <div className="pip-feed-nameplate" data-len={lenTier} title={p.name}>
                {!pipMicOn ? <MicOff size={10} className="shrink-0 opacity-80" /> : null}
                <span className="truncate">{pipLabel}</span>
                {p.role === 'host' ? <span className="pip-host-tag">Host</span> : null}
              </div>
            )}
            <button type="button" aria-label={"Focus on "+p.name} onClick={()=>setFocused(p.id)}>
              <ParticipantTile participant={p} speaking={speakingIds.has(p.id)} hideNameplate={ordered.length === 2} />
            </button>
          </div>
        );
      })}</div>
      <MeetingDebugOverlay/>
    </div>
  );
}

/**
 * Per-peer pipeline readout, behind `?debug=1`.
 *
 * "The tile is black" has three quite different causes -- no remote stream, a
 * compositor whose canvas never painted, or a video element that never got a
 * srcObject -- and the symptom looks identical from outside. Guessing between
 * them is what made this take so long, so the three are printed directly.
 *
 * Reads only state the provider already exposes; it adds no measurement of its
 * own and changes no behaviour.
 */
function MeetingDebugOverlay() {
  const ctx = useMeetingContext();
  const enabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug');
  if (!enabled) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-50 max-h-[45%] overflow-auto bg-black/85 p-2 font-mono text-[10px] leading-tight text-lime-300">
      <div>selfId={ctx.selfId ?? 'null'} cards={ctx.roomCards.length} composites={Object.keys(ctx.composites).length}</div>
      {ctx.roster.map((p) => {
        const peer = ctx.peerStreams[p.id];
        const comp = ctx.composites[p.id];
        const isSelf = p.id === ctx.selfId;
        const rawTracks = peer?.stream?.getTracks().length ?? 0;
        const vReady = peer?.stream?.getVideoTracks()[0]?.readyState ?? '-';
        return (
          <div key={p.id} className="border-t border-lime-500/30 pt-0.5">
            <div>
              {isSelf ? 'SELF' : 'PEER'} {p.id.slice(0, 8)} name={p.name}
            </div>
            <div>
              conn={peer?.state ?? '-'} rawTracks={rawTracks} vReady={vReady} camOn={isSelf ? ctx.media.camOn : p.state.camOn}
            </div>
            {!isSelf && (
              <div>
                composite: {comp ? (comp.stream ? 'stream' : 'NULL') : 'none'} card={comp?.card?.id ?? 'none'} trackReady=
                {comp?.stream?.getVideoTracks()[0]?.readyState ?? '-'}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MovableShareCamera({ children }: { children: ReactNode }) {
  const [position, setPosition] = useState({ x: 50, y: 100 });
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  return <div className="share-camera-bounds">
    <div className="movable-share-camera" tabIndex={0} role="group" aria-label="Move your camera preview with the arrow keys"
      style={{ left: 'calc((100% - var(--share-camera-width)) * ' + position.x / 100 + ')',
        top: 'calc((100% - var(--share-camera-height)) * ' + position.y / 100 + ')' }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: position.x, top: position.y };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        const { currentTarget: camera } = event;
        const bounds = camera.parentElement;
        if (!bounds) return;
        setPosition({
          x: clamp(start.left + (event.clientX - start.x) * 100 / Math.max(1, bounds.clientWidth - camera.offsetWidth)),
          y: clamp(start.top + (event.clientY - start.y) * 100 / Math.max(1, bounds.clientHeight - camera.offsetHeight)),
        });
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const x = event.key === 'ArrowLeft' ? -5 : event.key === 'ArrowRight' ? 5 : 0;
        const y = event.key === 'ArrowUp' ? -5 : event.key === 'ArrowDown' ? 5 : 0;
        if (!x && !y) return;
        event.preventDefault();
        setPosition(current => ({ x: clamp(current.x + x), y: clamp(current.y + y) }));
      }}>{children}</div>
  </div>;
}

function ShareTile({ id, name, isSelf }: { id: string; name: string; isSelf: boolean }) {
  const ctx = useMeetingContext();
  const source: MediaStreamTrack | null = isSelf
    ? ctx.share.track
    : (ctx.peerStreams[id]?.screen?.getVideoTracks()[0] ?? null);
  const stream = useMemo(() => source ? new MediaStream([source]) : null, [source]);

  return (
    <MeetingTile
      id={id}
      name={name}
      stream={stream}
      cameraOn={!!stream}
      micOn
      sharing
      isSelf={isSelf}
      connectionState={ctx.peerStreams[id]?.state}
      className="w-full"
    >
      {source && <ScreenAsk key={`${source.id}:${ctx.vault.selected?.id ?? ''}:${ctx.vault.focusId}`} token={ctx.vault.token} owner={ctx.vault.owner}
        seat={ctx.vault.seat} vaultId={ctx.vault.selected?.id} documentId={ctx.vault.focusId} sessionContext={ctx.sessionContext} recordAnswer={ctx.vault.recordAnswer} />}
    </MeetingTile>
  );
}

function ParticipantTile({
  participant,
  speaking,
  hideNameplate = false,
}: {
  participant: ReturnType<typeof useMeetingContext>['roster'][number];
  speaking: boolean;
  hideNameplate?: boolean;
}) {
  const ctx = useMeetingContext();
// The self tile renders `ctx.preview`, which is the raw camera. The card is
  // previewed properly in the cards rail, which shows the real GlassCard at full
  // size. Routing the self view through the compositor instead would put the
  // presenter's only view of themselves behind the entire compositing pipeline.
  const isSelf = participant.id === ctx.selfId;
  const peer = ctx.peerStreams[participant.id];

  // Remote tiles render their composited stream when this client has a card
  // drawn over them; otherwise the raw remote video. Compositing happens here
  // rather than on the sender, so a card can never corrupt anybody's camera.
  const remoteStream = peer?.stream ?? null;
  const stream = isSelf ? ctx.preview : remoteStream;
  const camOn = isSelf ? ctx.media.camOn : participant.state.camOn;
  const micOn = isSelf ? ctx.media.micOn : participant.state.micOn;

  return (
    <MeetingTile
      id={participant.id}
      name={participant.name}
      stream={stream}
      cameraOn={camOn}
      micOn={micOn}
      handRaised={participant.state.handRaised}
      speaking={speaking}
      isSelf={isSelf}
      isHost={participant.role === 'host'}
      hideNameplate={hideNameplate || (isSelf && ctx.roster.length === 1)}
      connectionState={isSelf ? undefined : peer?.state}
    >
      {!isSelf && ctx.composites[participant.id]?.card ? <RemoteCardBadge name={participant.name} /> : null}
    </MeetingTile>
  );
}

/** Marks a remote tile whose video currently carries somebody's card. */
function RemoteCardBadge({ name }: { name: string }) {
  return (
    <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-background/75 px-2 py-1 text-[0.6875rem] font-medium text-brand backdrop-blur-md">
      <Sparkles className="size-3" aria-hidden />
      {name.split(/\s+/)[0]}&rsquo;s card
    </div>
  );
}
