import { InkHeading } from "./landing/InkHeading";
import { useEffect, useLayoutEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { ArrowUp, ArrowUpRight, ChevronDown } from "lucide-react";
import { Video } from "./components/InkIcons";
import { SpringRail } from "./components/SpringRail";
import { FirstView, sections } from "./landing/FirstView";
import { MeadowWalk, grassPath } from "./landing/MeadowWalk";
import { useSceneActive } from "./landing/useSceneActive";
import { ThemeToggle } from "./components/Appearance";
import { readSignedInHint, useAuth } from "./auth/AuthContext";
import { isAccountAuthEnabled } from "@/lib/env";
import { isDemoSession } from "@/lib/demo-session";
import { trackEvent } from "@/lib/analytics";
import { useMotionPrefs } from "./motion";
import MeetingExample from "./landing/MeetingExample";
import SketchBench from "./landing/SketchBench";
import ListeningHero from "./landing/ListeningHero";
import PeerMeshSection from "./landing/PeerMeshSection";
import ScreenAskShowcase from "./landing/ScreenAskShowcase";
import { MeadowFlowers } from "./landing/MeadowFlowers";
import "./landing/signal.css";
import "./landing/experience.css";
import "./landing/landing-film.css";
import "./landing/sky.css";
import "./landing/entrances.css";
import "./landing/friends.css";
import "./landing/landing-extras.css";
import "./landing/mobile.css";
import "./landing/composition.css";



function layoutTop(el: HTMLElement) {
  let top = 0;
  let node: HTMLElement | null = el;
  while (node) {
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return top;
}

function scrollToSection(id: string, behavior: ScrollBehavior = "smooth") {
  const el = document.getElementById(id);
  if (!el) return;
  el.querySelectorAll<HTMLElement>("[data-arrive='waiting']").forEach(node => {
    node.setAttribute("data-arrive", "in");
  });
  if (el.getAttribute("data-arrive") === "waiting") el.setAttribute("data-arrive", "in");

  const nav = document.querySelector<HTMLElement>(".sky-nav");
  const navBottom = nav ? nav.offsetTop + nav.offsetHeight : 76;
  const topGap = 20;
  const bottomGap = 20;
  const avail = window.innerHeight - navBottom - topGap - bottomGap;

  // Use offsetTop / offsetHeight so entrance transforms (`surface-in` translate) never skew the target.
  const cs = getComputedStyle(el);
  const padTop = parseFloat(cs.paddingTop) || 0;
  const padBottom = parseFloat(cs.paddingBottom) || 0;
  const contentTop = layoutTop(el) + padTop;
  const contentHeight = Math.max(1, el.offsetHeight - padTop - padBottom);

  const desiredTop = contentHeight <= avail
    ? contentTop - navBottom - topGap - (avail - contentHeight) / 2
    : contentTop - navBottom - topGap;

  window.scrollTo({ top: Math.max(0, Math.round(desiredTop)), behavior });
}

function readPrerenderOffset(baseDelaySec = 0): CSSProperties | undefined {
  if (typeof window === "undefined") return undefined;
  const t0 = (window as { __orumiHeroT0?: number }).__orumiHeroT0;
  if (typeof t0 !== "number") return undefined;
  const elapsed = Math.max(0, (performance.now() - t0) / 1000);
  if (elapsed >= 1.2) return { animation: "none" };
  return { animationDelay: `${(baseDelaySec - elapsed).toFixed(3)}s` };
}

function Header({workspace}:{workspace:boolean}) {
  const [navStyle] = useState<CSSProperties | undefined>(() => readPrerenderOffset(0));
  const [navItemStyle] = useState<CSSProperties | undefined>(() => readPrerenderOffset(0.2));
  const [open,setOpen] = useState(() => !!document.querySelector("#first-view details[open]"));
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest(".sky-nav")) setOpen(false);
    };
    document.querySelector("#site-links")?.scrollTo(0, 0);
    const layout = window.matchMedia("(max-width: 900px)");
    const close = () => setOpen(false);
    layout.addEventListener("change", close);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      layout.removeEventListener("change", close);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);
  const [current,setCurrent] = useState("");
  const [scrolled,setScrolled] = useState(() => typeof window !== "undefined" && window.scrollY > 36);
  useEffect(()=>{
    const targets = sections.map(([,id])=>document.getElementById(id));
    const update = () => {
      setScrolled(window.scrollY > 36);
      const y = window.innerHeight * .42;
      setCurrent(targets.find(el => el && el.getBoundingClientRect().top <= y && el.getBoundingClientRect().bottom > y)?.id ?? "");
    };
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && document.querySelector(".sky-menu[aria-expanded=true]")) { setOpen(false); document.querySelector<HTMLButtonElement>(".sky-menu")?.focus(); } };
    window.addEventListener("keydown",close);
    window.addEventListener("scroll",update,{passive:true});
    update();
    if (window.location.hash) {
      const hashId = window.location.hash.slice(1);
      if (sections.some(([, id]) => id === hashId)) {
        window.requestAnimationFrame(() => scrollToSection(hashId, "auto"));
      }
    }
    return ()=>{window.removeEventListener("scroll",update);window.removeEventListener("keydown",close)};
  },[]);
  return <>
    <div className="sky-top-guard" data-scrolled={scrolled} aria-hidden="true" />
    <header className="sky-nav" data-open={open} style={navStyle}>
    <Link to="/" className="sky-logo" style={navItemStyle} onClick={e => {
      setOpen(false);
      if (window.location.pathname === "/") {
        e.preventDefault();
        const reduced = document.documentElement.dataset.motion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      }
    }}>Orumi</Link>
    <nav id="site-links" className="orumi-nav-links" style={navItemStyle} onClick={()=>setOpen(false)}>
      <SpringRail />
      {sections.map(([label,id],index)=><a style={{"--link-order":index} as CSSProperties} key={id} href={"#"+id} aria-current={current===id?"location":undefined} onClick={e=>{
        e.preventDefault();
        setOpen(false);
        setCurrent(id);
        const reduced = document.documentElement.dataset.motion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        scrollToSection(id, reduced ? "auto" : "smooth");
        window.history.replaceState(null, "", "#" + id);
      }}>{label}</a>)}
      <Link
        to={workspace?"/dashboard":"/login"}
        onPointerEnter={() => { if (workspace) void import("./dashboard/VaultsPage").catch(() => {}); }}
        onFocus={() => { if (workspace) void import("./dashboard/VaultsPage").catch(() => {}); }}
        onClick={()=>trackEvent("cta_clicked",{cta_name:workspace?"dashboard":"sign_in",location:"header"})}
      >{workspace?"Dashboard":"Sign in"}</Link>
    </nav>
    <span className="sky-nav-slot" style={navItemStyle}><ThemeToggle/></span>
    <Link className="ink-button orumi-nav-cta" style={navItemStyle} to="/meet" onClick={()=>trackEvent("cta_clicked",{cta_name:"open_room",location:"header"})}><Video size={15}/> Open meeting room</Link>
    <button type="button" className="sky-menu" style={navItemStyle} aria-label="Menu" aria-expanded={open} aria-controls="site-links" onClick={()=>setOpen(!open)}><span aria-hidden="true" className="menu-lines"><i/><i/><i/></span></button>
  </header>
  </>;
}

function Meadow() {
  const {reduced,toggle} = useMotionPrefs();
  const fizz = useSceneActive<HTMLDivElement>();
  return <footer className="meadow" id="meet">
    <InkHeading>Bring it into the room.</InkHeading>
    <Link className="ink-button" to="/meet" onClick={()=>trackEvent("cta_clicked",{cta_name:"open_room",location:"footer"})}><Video size={19}/> Start a meeting</Link>
    <div className="hills">
      <svg viewBox="0 0 1440 210" preserveAspectRatio="none" aria-hidden="true">
        <path fill="var(--far)" d="M0 25Q190 5 491 97T1120 70T1440 29V210H0Z"/>
        <path fill="var(--mid)" d="M0 84Q220 27 601 114T1264 91L1440 70V210H0Z"/>
        <path fill="var(--grass)" d={grassPath}/>
      </svg>
      <MeadowWalk/>
      <MeadowFlowers active={fizz.active}/>
    </div>
    <div className="meadow-links">
      <strong>© {new Date().getFullYear()} Orumi</strong>
      <Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms of Service</Link><Link to="/dashboard">Dashboard</Link><Link to="/help">Help</Link>
      <button type="button" onClick={toggle} aria-pressed={!reduced}>{reduced?"Motion reduced":"Motion on"}</button>
      <a href="#main" aria-label="Back to top"><ArrowUp size={18}/></a>
    </div>
    <div ref={fizz.ref} className="field-type" data-fizz={fizz.active?"on":"paused"} aria-hidden="true"><span>Orumi</span></div>
  </footer>
}

const questions = [
  ["How do I join a call?","Open the meeting room and paste your invite link or code. You can check your camera and microphone before joining."],
  ["Who sees my answers?","Hosts and co-hosts share internet and vault answers with everyone in the meeting. Other participants see their own internet answers privately."],
  ["Which documents can I use?","Add PDF, DOCX, CSV or XLSX files up to 12 MB each in Vaults. Wait for the document to be ready before asking a question."],
  ["Do I need to use gestures?","No. Drag a card with your mouse or touch, or focus the card and use the arrow keys. Use the buttons to change its size."],
  ["Do I need an account?","You can join a room using an invite link and a display name. Guest vaults are tied to the browser where you created them."],
  ["Which browser should I use?","For voice and camera features, use an up-to-date Chrome or Edge browser and allow microphone and camera access. You can also type a prompt."],
];

function useEntrances() {
  useLayoutEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-arrive", "in");
        observer.unobserve(entry.target);
      }
    }, {rootMargin:"0px 0px -5% 0px"});
    const items = document.querySelectorAll<HTMLElement>(
      ".sky-home :is(.sky-demo,.sky-story>div,.sr-hero>*,.sr-sketch-section>*,.sky-faq>*,.meadow>*)"
    );
    items.forEach(item => {
      if (item instanceof HTMLDetailsElement) item.style.setProperty("--row-delay", Array.from(item.parentElement!.querySelectorAll("details")).indexOf(item)*42+"ms");
      item.dataset.arrive = "waiting";
      observer.observe(item);
    });
    return () => {
      observer.disconnect();
      items.forEach(item => delete item.dataset.arrive);
    };
  }, []);
}

export default function App() {
  useEntrances();
  const {status,session}=useAuth();
  const hintedSignedIn = status === "loading" && readSignedInHint();
  const workspace=!isAccountAuthEnabled() || hintedSignedIn || (status==="signed-in" && !isDemoSession(session));
  return <div className="signal-home sky-home">
    <a className="sr-skip" href="#main">Skip to content</a>
    <Header workspace={workspace}/>
    <main id="main" tabIndex={-1}>
      <FirstView
        onMeet={()=>trackEvent("cta_clicked",{cta_name:"open_room",location:"hero"})}
        onDemo={e=>{
          e.preventDefault();
          trackEvent("cta_clicked",{cta_name:"try_demo",location:"hero"});
          const reduced = document.documentElement.dataset.motion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          scrollToSection("demo", reduced ? "auto" : "smooth");
          window.history.replaceState(null, "", "#demo");
        }}
      />
      <MeetingExample/>
      <ListeningHero/>
      <ScreenAskShowcase/>
      <SketchBench/>
      <PeerMeshSection/>
      <section className="sky-faq" id="integrations">
        <InkHeading>Before <span className="story-accent">the call</span></InkHeading>
        {questions.map(([q,a])=><details name="questions" key={q}><summary>{q}<ChevronDown size={18}/></summary><p>{a}</p></details>)}
        <Link to="/help">Visit the help centre <ArrowUpRight size={16}/></Link>
      </section>
    </main>
    <Meadow/>
  </div>
}
