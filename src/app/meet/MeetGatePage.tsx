import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Elephant } from "../components/Elephant";
import { ThemeToggle } from "../components/Appearance";
import { Video } from "../components/InkIcons";
import { ArrowRight } from "lucide-react";
import { normalizeCode, CODE_PLACEHOLDER, createCodeGenerator } from "@stash/meeting-spec";
import { useAuth } from "@/app/auth/AuthContext";
import { isDemoSession } from "@/lib/auth";
import { isAccountAuthEnabled } from "@/lib/env";
import { MeetFrame } from "./components/MeetFrame";
import { RoomBrand } from "./components/RoomBrand";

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
  const signedInHost = !accountsEnabled || (status === "signed-in" && !!session && !isDemoSession(session));
  useEffect(() => { void import('./MeetRoomPage'); }, []);
  const [code, setCode] = useState("");
  const normalized = inviteCode(code);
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
        <section className="entry-door" aria-labelledby="entry-title">
          <h2 id="entry-title">Start a meeting</h2>
          <p>
            {accountsEnabled && !signedInHost
              ? "Sign in with your Orumi account to host a meeting and connect your private vaults."
              : "Check your camera and microphone before you join."}
          </p>
          <button className="flow-primary" onClick={create} disabled={accountsEnabled && status === "loading"}>
            <Video />
            {accountsEnabled && !signedInHost ? "Sign in to start a meeting" : "New meeting"}
            <ArrowRight />
          </button>
          <div className="entry-or">
            <span />
            or
            <span />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (normalized) navigate("/meet/" + normalized);
            }}
          >
            <label htmlFor="room-code">Join with a code or link</label>
            <input
              id="room-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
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
            <button className="flow-secondary" disabled={!normalized} type="submit">
              Join meeting
              <ArrowRight />
            </button>
          </form>
          <small>You can join with your camera off.</small>
        </section>
      </main>
      <footer className="flow-bottom">
        <span>Orumi</span>
        <Link to="/help">Meeting help ↗</Link>
      </footer>
    </MeetFrame>
  );
}
