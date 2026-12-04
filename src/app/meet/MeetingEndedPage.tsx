import { Link, useLocation } from "react-router";
import { ArrowRight, Check } from "lucide-react";
import { MeetFrame } from "./components/MeetFrame";
import { RoomBrand } from "./components/RoomBrand";
import { formatElapsed } from "./hooks/useMeetingClock";
import { normalizeCode } from "@stash/meeting-spec";

export default function MeetingEndedPage() {
  const { state } = useLocation();
  const code = normalizeCode(state?.code);
  const elapsed = typeof state?.elapsed === "number" ? state.elapsed : 0;
  return (
    <MeetFrame className="meeting-ended">
      <header className="flow-header">
        <RoomBrand />
        <Link to="/">Back to the site ↗</Link>
      </header>
      <main className="after-meeting">
        <span className="after-check">
          <Check />
        </span>
        <span className="flow-eyebrow">Room to breathe</span>
        <h1>
          See you in
          <br />
          the next conversation.
        </h1>
        <p>You have left the room. Your camera, microphone and finger controls have been released.</p>
        {elapsed > 0 && <span className="after-duration">Time together · {formatElapsed(elapsed)}</span>}
        <div>
          <Link className="flow-primary" to="/meet">
            Back to meetings
            <ArrowRight />
          </Link>
          {code && (
            <Link className="flow-secondary" to={"/meet/" + code}>
              Rejoin this room
            </Link>
          )}
        </div>
      </main>
    </MeetFrame>
  );
}
