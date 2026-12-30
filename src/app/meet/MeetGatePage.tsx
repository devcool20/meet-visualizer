import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Elephant } from "../components/Elephant";
import { ThemeToggle } from "../components/Appearance";
import { Video } from "../components/InkIcons";
import { ArrowRight } from "lucide-react";
import { normalizeCode, CODE_PLACEHOLDER, createCodeGenerator } from "@stash/meeting-spec";
import { readSignedInHint, useAuth } from "@/app/auth/AuthContext";
import { isDemoSession } from "@/lib/auth";
import { isAccountAuthEnabled } from "@/lib/env";
import { MeetFrame } from "./components/MeetFrame";
import { RoomBrand } from "./components/RoomBrand";
import { MeetingUnavailableError, probeRoom } from "./lib/meeting-url";

const nextCode = createCodeGenerator(() => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);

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
  const { status, session } = useAuth();
  const accountsEnabled = isAccountAuthEnabled();
  const [signedInHint] = useState(() => readSignedInHint());
  const signedInHost =
    !accountsEnabled ||
    (status === "signed-in" && !!session && !isDemoSession(session)) ||
    (status === "loading" && signedInHint);
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const normalized = inviteCode(code);
  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!normalized || checking) return;
    setChecking(true);
    setJoinError(null);
    try {
      const room = await probeRoom(normalized);
      if (!room.exists) {
        setJoinError("No active meeting found with that code. Check the code with your host.");
        return;
      }
      if (room.ended) {
        setJoinError("This meeting has already ended.");
        return;
      }
      if (room.active === false) {
        setJoinError("This meeting has not started yet. Ask the host to start it.");
        return;
      }
      navigate("/meet/" + normalized);
    } catch (err) {
      setJoinError(
        err instanceof MeetingUnavailableError
          ? err.message
          : "Could not verify that meeting right now. Please try again.",
      );
    } finally {
      setChecking(false);
    }
  }
  function create() {
    const hostTarget = "/meet/" + nextCode() + "?host=1";
    if (accountsEnabled && !signedInHost) {
      navigate("/login", { state: { from: hostTarget } });
      return;
    }
    navigate(hostTarget);
  }
  return (
    <MeetFrame className="meeting-entry">
      <header className="flow-header">
        <RoomBrand /><ThemeToggle/>
        {status === "signed-in" && !!session && !isDemoSession(session) && (
          <Link to="/dashboard">
            Dashboard <ArrowRight />
          </Link>
        )}
      </header>
      <main className="entry-layout">
        <section className="entry-intro">
          <h1>Meeting <em>room.</em></h1>
          <p>Bring a report, ask a question, or sketch an idea together.</p>
          <Elephant interactive/>
        </section>
        <section className="entry-door" aria-label="Start or join a meeting">
          <div className="entry-host">
            <h2>Start a meeting</h2>
            <p>
              {accountsEnabled && !signedInHost
                ? "Sign in to host a meeting and connect your private vaults."
                : "Check your camera and microphone before you join."}
            </p>
            <button
              className="flow-primary"
              onPointerEnter={() => { void import("./MeetRoomPage").catch(() => {}); }}
              onFocus={() => { void import("./MeetRoomPage").catch(() => {}); }}
              onClick={create}
              disabled={accountsEnabled && status === "loading" && !signedInHint}
            >
              <Video />
              {accountsEnabled && !signedInHost ? "Sign in to start a meeting" : "New meeting"}
              <ArrowRight />
            </button>
          </div>
          <form onSubmit={(e) => { void handleJoin(e); }}>
            <h2>Join a meeting</h2>
            <label htmlFor="room-code">Meeting code or invite link</label>
            <input
              id="room-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (joinError) setJoinError(null);
              }}
              placeholder={CODE_PLACEHOLDER}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={(code.trim() !== "" && !normalized) || !!joinError}
              aria-describedby="code-guidance"
            />
            <p
              id="code-guidance"
              role={joinError ? "alert" : undefined}
              data-invalid={(code.trim() !== "" && !normalized) || !!joinError}
            >
              {joinError
                ? joinError
                : code.trim() && !normalized
                  ? "Check the code or paste the full invite link."
                  : "Use the code your host shared with you."}
            </p>
            <button className="flow-secondary" disabled={!normalized || checking} type="submit">
              {checking ? "Checking meeting…" : "Join meeting"}
              <ArrowRight />
            </button>
            <small>You can join with your camera off.</small>
          </form>
        </section>
      </main>
      <footer className="flow-bottom">
        <span>Orumi</span>
        <Link to="/help">Meeting help ↗</Link>
      </footer>
    </MeetFrame>
  );
}
