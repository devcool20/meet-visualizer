/**
 * The people panel.
 *
 * Two audiences, so two sections. The host sees controls; everyone sees the
 * roster. Moderation is deliberately separated from presence so "who is here"
 * and "what can I do about it" never blur together.
 *
 * A muted-by-host request mutes the recipient immediately (in the provider), so
 * this panel only has to tell them it happened.
 */
import { Mic, MicOff, Video, VideoOff } from "@/app/components/InkIcons";
import { Shield, UserMinus } from "lucide-react";
import { useState } from 'react';
import { EndMeetingDialog } from './EndMeetingDialog';
import { cn } from '@/app/components/ui/utils';
import { initialsOf, hueOf } from './MeetFrame';
import { useMeetingContext } from '../MeetingProvider';

export function PeoplePanel() {
  const ctx = useMeetingContext();
  const [ending, setEnding] = useState(false);
  const self = ctx.roster.find((p) => p.id === ctx.selfId);
  const others = ctx.roster.filter((p) => p.id !== ctx.selfId);

  return (
    <div className="people-panel">
      <p role="status" className="people-note">
        {ctx.isHost ? "Hosts and co-hosts present cards from the internet and their own vaults. Only you can end the meeting."
          : ctx.canPresent ? "You’re a co-host. Your internet and vault cards are shared with everyone."
          : "Your internet cards are private. The host can make you a co-host to present cards."}
      </p>

      {ctx.pendingJoiners.length > 0 ? (
        <section className="people-section">
          <h3 className="people-label people-label-accent">
            <Shield className="size-3" />
            Waiting at the door
          </h3>
          <ul className="people-list">
            {ctx.pendingJoiners.map((joiner) => (
              <li key={joiner.id} className="people-wait-row">
                <span className="people-wait-name">{joiner.name}</span>
                <button type="button" onClick={() => ctx.admit(joiner.id)} className="people-chip-btn">
                  Admit
                </button>
                <button type="button" onClick={() => ctx.deny(joiner.id)} className="people-chip-btn people-chip-ghost">
                  Deny
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {self ? (
        <section className="people-section">
          <h3 className="people-label">You</h3>
          <PersonRow participant={self} />
        </section>
      ) : null}

      <section className="people-section">
        <h3 className="people-label">
          In this meeting · <span className="tabular-nums">{others.length}</span>
        </h3>
        {others.length === 0 ? (
          <p className="people-empty">
            Nobody else yet. Share the invite code to bring people in.
          </p>
        ) : (
          <ul className="people-list">
            {others.map((p) => (
              <li key={p.id} className="people-other-item">
                <div className="people-other-top">
                  <PersonRow participant={p} />
                  {ctx.isHost ? (
                    <div className="people-actions">
                      <IconAction
                        label={p.state.micOn ? `Ask ${p.name} to mute` : 'Mic is already muted'}
                        disabled={!p.state.micOn}
                        onClick={() => ctx.requestMute(p.id)}
                      >
                        {p.state.micOn ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
                      </IconAction>
                      <IconAction label={`Remove ${p.name}`} danger onClick={() => ctx.removeParticipant(p.id)}>
                        <UserMinus className="size-3.5" />
                      </IconAction>
                    </div>
                  ) : null}
                </div>
                {ctx.isHost && (
                  <button
                    type="button"
                    className="people-cohost-btn"
                    aria-label={p.coHost ? "Remove co-host role from " + p.name : "Make " + p.name + " co-host"}
                    onClick={() => ctx.setCoHost(p.id, !p.coHost)}
                  >
                    {p.coHost ? "Remove co-host role" : "Make co-host"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {ctx.isHost && (
        <div className="room-host-actions">
          <span className="people-label">Host controls</span>
          <button type="button" onClick={() => setEnding(true)}>End meeting for everyone</button>
        </div>
      )}
      {ending && <EndMeetingDialog onClose={() => setEnding(false)} />}
      <p className="people-footnote">
        Video and audio travel peer to peer over WebRTC. Orumi relays the connection and holds a
        validated copy of every card that goes on air so the room can read them.
      </p>
    </div>
  );
}

function PersonRow({
  participant,
}: {
  participant: ReturnType<typeof useMeetingContext>['roster'][number];
}) {
  const hue = hueOf(participant.id);
  return (
    <div className="people-row">
      <span
        aria-hidden="true"
        className="people-avatar"
        style={{ background: `color-mix(in srgb, hsl(${hue} 58% 62%) 22%, var(--secondary))` }}
      >
        {initialsOf(participant.name)}
      </span>
      <span className="people-name-wrap">
        <span className="people-name">{participant.name}</span>
        {participant.role === 'host' || participant.coHost ? (
          <span className="people-role-badge">
            {participant.role === 'host' ? 'Host' : 'Co-host'}
          </span>
        ) : null}
        {participant.state.handRaised ? <span aria-label="Hand raised" className="text-xs">✋</span> : null}
      </span>
      <span className="people-status">
        {participant.state.sharing ? <span className="people-sharing">Sharing</span> : null}
        <span title={participant.state.micOn ? 'Mic on' : 'Muted'} className={cn(participant.state.micOn ? 'people-icon-on' : 'people-icon-off')}>
          {participant.state.micOn ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
        </span>
        <span title={participant.state.camOn ? 'Camera on' : 'Camera off'} className={cn(participant.state.camOn ? 'people-icon-on' : 'people-icon-off')}>
          {participant.state.camOn ? <Video className="size-3.5" /> : <VideoOff className="size-3.5" />}
        </span>
      </span>
    </div>
  );
}

function IconAction({
  label,
  children,
  onClick,
  danger,
  disabled,
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn('people-icon-btn', danger && 'people-icon-btn-danger')}
    >
      {children}
    </button>
  );
}
