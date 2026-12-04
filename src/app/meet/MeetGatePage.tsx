import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight, ArrowUpRight, Hand, Loader2, Video } from "lucide-react";
import { normalizeCode, CODE_PLACEHOLDER } from "@stash/meeting-spec";
import { MeetFrame } from "./components/MeetFrame";
import { RoomBrand } from "./components/RoomBrand";
import { MeetingUnavailableError, reserveRoom } from "./lib/meeting-url";

function inviteCode(input: string) {
  const direct = normalizeCode(input);
  if (direct) return direct;
  try {
    const url = new URL(input.trim());
    if (!["https:", "http:"].includes(url.protocol)) return null;
    return normalizeCode(url.pathname.match(/^\/meet\/([^/]+)\/?$/)?.[1]);
  } catch {
    return null;
  }
}
export default function MeetGatePage() {
  const navigate = useNavigate();
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const normalized = inviteCode(code);
  async function create() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const room = await reserveRoom();
      navigate("/meet/" + room.code + "?host=1");
    } catch (e) {
      setError(
        e instanceof MeetingUnavailableError ? e.message : "The room could not be opened. Please try again.",
      );
      setBusy(false);
    }
  }
  return (
    <MeetFrame className="meeting-entry">
      <header className="flow-header">
        <RoomBrand />
        <Link to="/">
          Back to the site <ArrowUpRight />
        </Link>
      </header>
      <main className="entry-layout">
        <section className="entry-intro">
          <span className="flow-eyebrow">
            <span /> Stash Live meetings
          </span>
          <h1>
            A little more
            <br />
            room for ideas.
          </h1>
          <p>
            A conversation, your working material and space to think together. Start a room or join the people
            already there.
          </p>
          <div className="entry-room-art" aria-hidden="true">
            <div className="entry-art-top">
              <i />
              <i />
              <i />
              <span>One shared space</span>
            </div>
            <div className="entry-art-stage">
              <div className="entry-art-avatar">Hi.</div>
              <div className="entry-art-note">
                <span>ROOM FOR THOUGHT</span>
                <b>
                  Make it
                  <br />
                  visible.
                </b>
                <i />
                <i />
              </div>
              <div className="entry-art-hand">
                <Hand />
              </div>
            </div>
            <div className="entry-art-strip">
              <i />
              <i />
              <i />
            </div>
          </div>
        </section>
        <section className="entry-door" aria-labelledby="entry-title">
          <span className="flow-eyebrow">Come on in</span>
          <h2 id="entry-title">Your next conversation.</h2>
          <p>Create a room, then check your camera and microphone before anyone sees you.</p>
          <button className="flow-primary" onClick={() => void create()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Video />}
            {busy ? "Preparing your room…" : "New meeting"}
            <ArrowRight />
          </button>
          <div className="entry-or">
            <span />
            or join a room
            <span />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (normalized && !busy) navigate("/meet/" + normalized);
            }}
          >
            <label htmlFor="room-code">Meeting code or invite link</label>
            <input
              id="room-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError("");
              }}
              placeholder={CODE_PLACEHOLDER}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="code-guidance"
            />
            <p id="code-guidance">
              {code && !normalized
                ? "Check the code or paste the full invite link."
                : "Use the code your host shared with you."}
            </p>
            <button className="flow-secondary" disabled={!normalized || busy} type="submit">
              Join meeting
              <ArrowRight />
            </button>
          </form>
          {error && (
            <div className="flow-error" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => void create()}>
                Try again
              </button>
            </div>
          )}
          <small>Your device check opens next. You can join with your camera off.</small>
        </section>
      </main>
      <footer className="flow-bottom">
        <span>Bring a thought. Find its place.</span>
        <Link to="/help">Need a hand? ↗</Link>
      </footer>
    </MeetFrame>
  );
}
