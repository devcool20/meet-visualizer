import { ArrowLeft as BackArrow } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Elephant } from "../components/Elephant";
import { ThemeToggle } from "../components/Appearance";
import { ArrowRight } from "lucide-react";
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
        <RoomBrand /><ThemeToggle/>
        <Link to="/"><BackArrow /> Back to the site</Link>
      </header>
      <main className="after-meeting">
        <Elephant interactive mood="bye"/>
        <h1>You’ve left the meeting.</h1>
        <p>Your camera and microphone are off.</p>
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
