import { Choice } from "@/app/components/Choice";
import { Elephant } from "../../components/Elephant";
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Mic, MicOff, MoreVertical, PencilLine, PhoneOff, Sparkles, Users, Video, VideoOff } from "@/app/components/InkIcons";
import { AudioLines, Captions, FlipHorizontal, MonitorUp } from "lucide-react";
import { Button } from '@/app/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/app/components/ui/tooltip';
import { cn } from '@/app/components/ui/utils';
import { MEETING_REACTIONS } from '@stash/meeting-spec';
import type { CardPosition } from '@stash/card-spec';
import { useMeetingContext } from '../MeetingProvider';
import type { CardPhase } from '../hooks/useStashLiveCards';
import { vaultProgressLabel } from '@/lib/vaults';

export function MeetingControls({
  onOpenInvite,
  onLeave,
  drawingDockRef,
}: {
  onOpenInvite: () => void;
  onLeave: () => void;
  drawingDockRef: (node: HTMLDivElement | null) => void;
}) {
  const ctx = useMeetingContext();
  const { media, stash } = ctx;
  const { vault } = ctx;
  const lastVault = useRef<string>();
  useEffect(() => {
    if (vault.selected) lastVault.current = vault.selected.id;
  }, [vault.selected]);
  const privateMode = !!(vault.selected || vault.requested);
  const sourceLabel = privateMode ? "Vault · Switch to internet" : "Internet · Switch to vault";
  function switchSource() {
    if (vault.changing) return;
    const items = vault.listing?.items ?? [];
    const next = items.find(item => item.id === lastVault.current) ?? (items.length === 1 ? items[0] : undefined);
    const picker = document.querySelector<HTMLDetailsElement>(".call-tools .vault-picker");
    if (!privateMode && !next) {
      if (picker) picker.open = true;
      return;
    }
    if (picker) picker.open = false;
    void vault.select(privateMode ? null : next!.id);
  }
  useEffect(() => {
    if (!vault.error) return;
    const picker = document.querySelector<HTMLDetailsElement>(".call-tools .vault-picker");
    if (picker) picker.open = true;
  }, [vault.error]);
  const [mascot,setMascot] = useState(()=>{
    try { return localStorage.getItem("stash.hideElephant") !== "1"; } catch { return true; }
  });
  const toggleMascot = () => {
    try { localStorage.setItem("stash.hideElephant",mascot ? "1" : "0"); } catch { /* Session only */ }
    setMascot(!mascot);
  };
  const [typing, setTyping] = useState(false);
  const vaultProgress = stash.phase === 'generating' && vault.selected ? vault.progress : undefined;
  useEffect(() => { setTyping(false); }, [vault.scope]);
  const askLabel = stash.supported
    ? stash.phase === 'idle' ? ctx.vault.selected ? 'Ask vault' : 'Ask' : stashLabel(stash.phase)
    : 'Type';
  const isListening = stash.phase === 'listening';
  const isBuilding = stash.phase === 'generating';
  return (
    <TooltipProvider delayDuration={300}>
      <div className="room-controls room-controls-compact" data-phase={stash.phase}>
        <ControlButton label={media.micOn ? 'Mute' : 'Unmute'} pressed={!media.micOn}
          onClick={() => ctx.setMicOn(!media.micOn)} danger={!media.micOn}
          icon={media.micOn ? <Mic size={19} /> : <MicOff size={19} />} />
        <ControlButton label={media.camOn ? 'Stop video' : 'Start video'} pressed={!media.camOn}
          onClick={() => ctx.setCamOn(!media.camOn)} danger={!media.camOn}
          icon={media.camOn ? <Video size={19} /> : <VideoOff size={19} />} />
        {mascot && (
          <DockElephant
            privateMode={privateMode}
            busy={vault.changing}
            interactive={vault.enabled}
            mood={vaultProgress ?? stash.phase}
            label={sourceLabel}
            title={vaultProgress ? vaultProgressLabel[vaultProgress] : vault.enabled ? sourceLabel : 'Internet · Only hosts and co-hosts can use a vault'}
            onPress={switchSource}
          />
        )}
        <AskPillButton
          label={stash.supported ? (ctx.vault.selected && stash.phase === "idle" ? "Ask vault" : stashLabel(stash.phase)) + (ctx.canPresent ? ' · Cards shared with everyone' : ' · Only you see your cards') + ' (Hold Shift to speak · Ctrl+Shift to review)' : 'Type a prompt'}
          text={askLabel}
          pressed={isListening}
          active={isListening}
          building={isBuilding}
          disabled={ctx.vault.changing || isBuilding}
          onClick={stash.supported ? stash.toggleListening : () => setTyping(true)}
        />
        <div className="drawing-dock" ref={drawingDockRef} />
        <MoreMenu mascot={mascot} toggleMascot={toggleMascot} onOpenInvite={onOpenInvite} onType={() => setTyping(true)} />
        <Button type="button" onClick={onLeave} aria-label={ctx.isHost ? "End meeting" : "Leave meeting"}
          className="end-call inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive p-0 text-destructive-foreground sm:size-11">
          <PhoneOff size={17} />
        </Button>
        {stash.phase === 'listening' && !typing && (
          <output className="room-voice-popover" aria-live="polite">
            {stash.interim || (stash.captureReady
              ? stash.speechProvider === 'deepgram' ? 'Listening with Deepgram…' : 'Listening with browser speech…'
              : 'Connecting speech recognition…')}
          </output>
        )}
        {stash.phase === 'failed' && stash.error && !typing && (
          <output className="room-voice-popover" role="status">{stash.error.message}</output>
        )}
        {stash.phase === 'generating' && !typing && (
          <output className="room-voice-popover" aria-live="polite">
            {stash.lastPrompt}
          </output>
        )}
        {(typing || stash.voiceDraft != null) && (
          <PromptForm key={stash.voiceDraft ?? "typed"} initialText={stash.voiceDraft ?? ""} review={stash.voiceDraft != null} privateScope={!!ctx.vault.selected} canPresent={ctx.canPresent} onClose={() => { setTyping(false); stash.clearVoiceDraft(); }}
            onSend={(text) => { setTyping(false); stash.clearVoiceDraft(); void stash.generateFrom(text); }} />
        )}
      </div>
    </TooltipProvider>
  );
}

function DockElephant({
  privateMode,
  busy,
  interactive,
  mood,
  label,
  title,
  onPress,
}: {
  privateMode: boolean;
  busy: boolean;
  interactive: boolean;
  mood: string;
  label: string;
  title: string;
  onPress: () => void;
}) {
  return (
    <span
      className="room-elephant room-elephant-dock"
      data-private={privateMode}
      aria-busy={busy}
      title={title}
    >
      <Elephant interactive={interactive} mood={mood} label={label} onPress={onPress} />
    </span>
  );
}

function AskPillButton({
  label,
  text,
  pressed,
  active,
  building,
  disabled,
  onClick,
}: {
  label: string;
  text: string;
  pressed: boolean;
  active: boolean;
  building: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const innerRef = useRef<HTMLSpanElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>();

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.ceil(el.getBoundingClientRect().width);
      if (next > 0) setMeasuredWidth(next);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text]);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-pressed={pressed}
          aria-label={label}
          className={cn(
            'inline-flex h-10 shrink-0 items-center justify-center rounded-full border p-0 transition-colors sm:h-11',
            active
              ? 'border-brand/50 bg-brand text-primary-foreground'
              : 'border-border bg-secondary text-foreground hover:bg-secondary/80',
            building ? 'voice-card-toggle is-building' : 'voice-card-toggle',
          )}
          data-state={pressed ? 'listening' : building ? 'building' : 'idle'}
        >
          <span
            className="ask-pill-sizer"
            style={measuredWidth ? { width: measuredWidth } : undefined}
          >
            <span ref={innerRef} className="ask-pill-inner">
              <Sparkles size={17} />
              <span key={text} className="ask-pill-label">{text}</span>
            </span>
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function PromptForm({ onSend, onClose, privateScope, canPresent, initialText = "", review = false }: {
  initialText?: string; review?: boolean;
  privateScope: boolean;
  canPresent: boolean;
  onSend: (text: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState(initialText);
  return (
    <form className="room-voice-popover room-prompt-form" onSubmit={event => {
      event.preventDefault();
      if (text.trim().length >= 2) onSend(text.trim());
    }} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <label htmlFor="room-card-prompt">{review ? 'Review your question' : privateScope ? 'Ask vault · Shared with everyone' : canPresent ? 'Ask for a card · Shared with everyone' : 'Ask for a card · Only you'}</label>
      <input id="room-card-prompt" autoFocus value={text} maxLength={220}
        onChange={event => setText(event.target.value)} placeholder="Type a prompt" />
      <div>
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={text.trim().length < 2}>{privateScope ? 'Ask vault' : 'Generate card'}</button>
      </div>
    </form>
  );
}

interface ControlButtonProps {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  pressed?: boolean;
  /** Brand state: "this is on". */
  active?: boolean;
  /** Destructive state: "this is off". */
  danger?: boolean;
  badge?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function ControlButton({
  label,
  icon,
  onClick,
  pressed,
  active,
  danger,
  badge,
  disabled,
  className,
}: ControlButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          aria-pressed={pressed}
          className={cn(
            'relative inline-flex size-10 shrink-0 sm:size-11 items-center justify-center rounded-full border transition-all duration-150 active:scale-95 disabled:opacity-50',
            danger
              ? 'border-destructive/40 bg-destructive/15 text-destructive'
              : active
                ? 'border-brand/40 bg-brand/15 text-brand'
                : 'border-border bg-card/60 text-foreground hover:bg-accent',
            className,
          )}
        >
          {icon}
          {badge}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

function MoreMenu({ onOpenInvite, onType, mascot, toggleMascot }: { mascot: boolean; toggleMascot: () => void; onOpenInvite: () => void; onType: () => void }) {
  const ctx = useMeetingContext();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  const position = ctx.cardPosition;

  return (
    <div className="relative">
      <ControlButton
        label="More meeting controls"
        icon={<MoreVertical className="size-5" />}
        active={open}
        onClick={() => setOpen((v) => !v)}
      />
      {createPortal(
        <div className="meeting-room">
            {open ? (
              <>
                <button
                  type="button"
                  aria-label="Close menu"
                  className="fixed inset-0 z-30 cursor-default"
                  onClick={() => setOpen(false)}
                />
                <div
                  className="room-more-panel fixed z-40 rounded-panel border border-border bg-card/95 shadow-lifted backdrop-blur-xl"
                >
                  <div className="room-more-scroll">
                    <MenuRow icon={<PencilLine size={16} />} label="Type a prompt"
                      onClick={() => { setOpen(false); onType(); }} />
                    <MenuRow icon={<Elephant/>} label={mascot?"Hide elephant":"Show elephant"}
                      onClick={() => { toggleMascot(); setOpen(false); }} />
                    <MenuRow icon={<MonitorUp size={16} />} label={ctx.share.sharing ? 'Stop sharing' : 'Share screen'}
                      onClick={() => { setOpen(false); void ctx.toggleShare(); }} />
                    {ctx.captionsSupported && <MenuRow icon={<Captions size={16} />}
                      label={ctx.captionsOn ? 'Turn captions off' : 'Turn captions on'}
                      onClick={() => { setOpen(false); ctx.setCaptionsOn(!ctx.captionsOn); }} />}
                    <MenuRow icon={<AudioLines size={16} />}
                      label={ctx.contextOn ? 'Turn context off' : 'Turn context on'}
                      onClick={() => { setOpen(false); ctx.setContextOn(!ctx.contextOn); }} />
                    <MenuRow icon={<Sparkles size={16} />} label="Cards in this meeting"
                      onClick={() => { setOpen(false); ctx.setPanel(ctx.panel === 'cards' ? 'none' : 'cards'); }} />
                    <MenuRow icon={<Users size={16} />} label="People" detail={String(ctx.roster.length)}
                      onClick={() => { setOpen(false); ctx.setPanel(ctx.panel === 'people' ? 'none' : 'people'); }} />
                    <MenuRow icon={<MessageSquare size={16} />} label="Chat"
                      detail={ctx.unread ? ctx.unread + ' unread' : undefined}
                      onClick={() => { setOpen(false); ctx.setPanel(ctx.panel === 'chat' ? 'none' : 'chat'); ctx.clearUnread(); }} />
                    <MenuRow icon={<Users size={16} />} label="Invite people"
                      onClick={() => { setOpen(false); onOpenInvite(); }} />
                    <details className="room-menu-reactions">
                      <summary>Reactions</summary>
                      <div>
                        {MEETING_REACTIONS.map(emoji => (
                          <button type="button" key={emoji} aria-label={'React with ' + emoji}
                            onClick={() => { ctx.sendReaction(emoji); setOpen(false); }}>{emoji}</button>
                        ))}
                      </div>
                    </details>
                    <label className="room-language-setting">
                      Voice language
                      <Choice value={ctx.stash.language} onValueChange={next => ctx.stash.setLanguage(next)}>
                        <option value="en-IN">English (India)</option>
                        <option value="hi-IN">Hindi</option>
                        <option value="en-US">English (US)</option>
                        <option value="en-GB">English (UK)</option>
                      </Choice>
                    </label>
                    <label className="room-language-setting">
                      Names to recognize
                      <input className="rounded-lg border border-border px-2 py-1" type="text"
                        placeholder="Comma-separated names" maxLength={400} value={ctx.stash.speechNames}
                        onChange={event => ctx.stash.setSpeechNames(event.target.value)} />
                    </label>
                    <div className="border-t border-border">
                      <span className="flex items-center gap-2 px-4 pt-3 text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground">
                        <FlipHorizontal className="size-3.5" />
                        Card position
                      </span>
                      <div className="flex gap-1 p-2">
                        {POSITION_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => ctx.setCardPosition(opt.value)}
                            aria-pressed={position === opt.value}
                            className={cn(
                              'flex-1 rounded-lg px-2 py-1.5 text-[0.75rem] transition-colors',
                              position === opt.value
                                ? 'bg-brand/15 text-brand'
                                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="border-t border-border">
                      <MenuRow
                        icon={<Mic className="size-4" />}
                        label={ctx.media.micOn ? 'Mute microphone' : 'Unmute microphone'}
                        onClick={() => ctx.setMicOn(!ctx.media.micOn)}
                      />
                    </div>
                  </div>
                </div>
              </>
            ) : null}
        </div>,
        document.getElementById("root") ?? document.body,
      )}
    </div>
  );
}

const POSITION_OPTIONS: { value: CardPosition; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

function MenuRow({
  icon,
  label,
  detail,
  on,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  detail?: string;
  on?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent"
    >
      <span className="mt-0.5 text-muted-foreground">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2 text-[0.875rem] text-foreground">
          {label}
          {on ? (
            <span
              aria-hidden="true"
              className="flex items-center gap-1 text-[0.6875rem] uppercase tracking-wide text-brand"
            >
              On
            </span>
          ) : null}
        </span>
        {detail ? (
          <span className="text-[0.75rem] text-muted-foreground">{detail}</span>
        ) : null}
      </span>
    </button>
  );
}

function stashLabel(phase: CardPhase): string {
  switch (phase) {
    case 'listening':
      return 'Listening…';
    case 'generating':
      return 'Building card…';
    case 'live':
      return 'Ask again';
    case 'failed':
      return 'Card failed';
    case 'unsupported':
      return 'Voice cards unavailable';
    default:
      return 'Ask with voice';
  }
}
