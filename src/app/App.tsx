import { ProductFilm } from './landing/ProductFilm';
import { InkHeading } from "./landing/InkHeading";
import { useEffect, useLayoutEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { ArrowUp, ArrowUpRight, ChevronDown, Play } from "lucide-react";
import { Video } from "./components/InkIcons";
import { HeroFriend } from "./landing/HeroFriend";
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

const sections = [["Demo","demo"],["Vaults","features"],["Peer mesh","peer-mesh"],["Screen Ask","screen-ask"],["Sketchpad","sketchpad"]];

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

function Header({workspace}:{workspace:boolean}) {
  const [open,setOpen] = useState(false);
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
  useEffect(()=>{
    const targets = sections.map(([,id])=>document.getElementById(id));
    const update = () => {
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
  return <header className="sky-nav" data-open={open}>
    <a href="/" className="sky-logo" onClick={()=>setOpen(false)}>Orumi</a>
    <nav id="site-links" onClick={()=>setOpen(false)}>
      {sections.map(([label,id],index)=><a style={{"--link-order":index} as CSSProperties} key={id} href={"#"+id} aria-current={current===id?"location":undefined} onClick={e=>{
        e.preventDefault();
        setOpen(false);
        setCurrent(id);
        const reduced = document.documentElement.dataset.motion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        scrollToSection(id, reduced ? "auto" : "smooth");
        window.history.replaceState(null, "", "#" + id);
      }}>{label}</a>)}
      <Link to={workspace?"/dashboard":"/login"} onClick={()=>trackEvent("cta_clicked",{cta_name:workspace?"dashboard":"sign_in",location:"header"})}>{workspace?"Dashboard":"Sign in"}</Link>
    </nav>
    <ThemeToggle/>
    <Link className="ink-button" to="/meet" onClick={()=>trackEvent("cta_clicked",{cta_name:"open_room",location:"header"})}><Video size={15}/> Open meeting room</Link>
    <button type="button" className="sky-menu" aria-label="Menu" aria-expanded={open} aria-controls="site-links" onClick={()=>setOpen(!open)}><span aria-hidden="true" className="menu-lines"><i/><i/><i/></span></button>
  </header>
}

const METEORS = [
  { len: "320px", travel: "max(74vw, 64vh)", dur: "8.6s", delay: "0.4s", tilt: "120deg", blaze: true },
  { len: "170px", travel: "max(50vw, 46vh)", dur: "10.4s", delay: "3.4s", tilt: "118deg" },
  { len: "260px", travel: "max(66vw, 58vh)", dur: "9.2s", delay: "5.8s", tilt: "122deg", blaze: true },
  { len: "130px", travel: "max(42vw, 40vh)", dur: "11.8s", delay: "7.6s", tilt: "117deg" },
  { len: "150px", travel: "max(44vw, 40vh)", dur: "12.4s", delay: "2.1s", tilt: "121deg" },
];

function Sky() {
  const sky = useSceneActive<HTMLDivElement>();
  return <div ref={sky.ref} className="sky-weather" data-active={sky.active ? "true" : "false"} aria-hidden="true">
    <div className="sky-meteors">
      {METEORS.map((meteor, index) => <span
        key={index}
        className="meteor"
        style={{ "--tilt": meteor.tilt } as CSSProperties}
      >
        <span
          className={meteor.blaze ? "meteor-body meteor-blaze" : "meteor-body"}
          style={{
            "--len": meteor.len,
            "--travel": meteor.travel,
            "--dur": meteor.dur,
            "--delay": meteor.delay,
          } as CSSProperties}
        />
      </span>)}
    </div>
    {[0,1,2,3].map(i=><svg key={i} viewBox="0 0 268 100">
      <path d="M19 92C-7 92 1 63 27 60Q26 38 57 41C66 -6 147 -11 164 39Q201 23 213 58Q253 54 263 78Q269 94 244 94Z"/>
      <path opacity=".42" fill="currentColor" d="M3 81Q6 97 37 91L238 94Q274 94 258 70Q244 85 208 75Q195 89 156 77Q108 89 73 74Q54 88 3 81"/>
    </svg>)}
    <i/><i/><i/><i/><i/>
  </div>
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
  ["Who sees my answers?","General cards are shared in the room. Answers from your private vault are visible only to you."],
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
      <section className="sky-hero" id="about">
        <Sky/>
        <HeroFriend/>
        <InkHeading as="h1">Orumi</InkHeading>
        <p><span>Ask out loud.</span> <span>See the answer in your call.</span></p>
        <div className="sky-actions">
          <Link to="/meet" className="ink-button" onClick={()=>trackEvent("cta_clicked",{cta_name:"open_room",location:"hero"})}><Video size={20}/> Open meeting room</Link>
          <a href="#demo" className="snow-button" onClick={e=>{
            e.preventDefault();
            trackEvent("cta_clicked",{cta_name:"try_demo",location:"hero"});
            const reduced = document.documentElement.dataset.motion === "reduced" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            scrollToSection("demo", reduced ? "auto" : "smooth");
            window.history.replaceState(null, "", "#demo");
          }}><Play size={15} fill="currentColor"/> Try the demo</a>
        </div>
      </section>
      <ProductFilm/>
      <MeetingExample/>
      <ListeningHero/>
      <PeerMeshSection/>
      <ScreenAskShowcase/>
      <SketchBench/>
      <section className="sky-faq" id="integrations">
        <InkHeading>Before the call</InkHeading>
        {questions.map(([q,a])=><details name="questions" key={q}><summary>{q}<ChevronDown size={18}/></summary><p>{a}</p></details>)}
        <Link to="/help">Visit the help centre <ArrowUpRight size={16}/></Link>
      </section>
    </main>
    <Meadow/>
  </div>
}
