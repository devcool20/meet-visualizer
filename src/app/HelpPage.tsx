import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { ArrowRight, Search, Video, X } from "lucide-react";
import { ThemeToggle } from "./components/Appearance";
import { HelpDemo } from "./HelpDemo";
import { guides } from "./helpGuides";
import "./help.css";

function Garden({ right = false }) {
  return (
    <svg
      aria-hidden="true"
      className="guide-garden"
      viewBox="0 0 144 78"
      shapeRendering="crispEdges"
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <g
          key={i}
          transform={
            "translate(" + (i * 29 + 12) + " " + [51, 29, 45, 17, 40][i] + ")"
          }
        >
          <g
            className="guide-stem"
            style={{ animationDelay: -(i + Number(right)) * 0.86 + "s" }}
          >
            <path
              fill="#549968"
              d="M-1 5h3v60h-3zM-1 22h-6v-3h-3v-6h6v3h3zM2 27v-6h3v-3h6v6H8v3z"
            />
            <path
              fill={
                ["#9774fa", "#ffac52", "#e991ba", "#8660ea", "#6aa1ff"][
                  (i + Number(right) * 2) % 5
                ]
              }
              d="M-4-11h8v5h5v3h3v7H6v5H3v2h-7V6h-5V3h-3v-7h5v-3h3Z"
            />
            <path fill="#ffe58b" d="M-4-4h8v8h-8z" />
            <path fill="#fff5c8" d="M-4-4h4v4h-4z" />
          </g>
        </g>
      ))}
    </svg>
  );
}

export default function HelpPage() {
  const { hash } = useLocation();
  const [search, setSearch] = useState("");
  const book = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const current = guides.find((g) => "#" + g.id === hash) ?? guides[0];
  const words = search.toLowerCase().trim().split(/\s+/);
  const matches = guides.filter((g) => {
    const copy = [g.name, g.title, g.intro, ...g.steps.flat()]
      .join(" ")
      .toLowerCase();
    return words.every((word) => copy.includes(word));
  });
  const guide = search.trim() ? matches[0] : current;
  useEffect(() => {
    const previous = document.title;
    document.title = current.name + " · Orumi Help";
    return () => {
      document.title = previous;
    };
  }, [current]);
  function openGuide() {
    setSearch("");
    requestAnimationFrame(() => {
      article.current?.focus({ preventScroll: true });
      if (
        matchMedia("(max-width: 720px)").matches ||
        (article.current?.getBoundingClientRect().top ?? 0) < 0
      )
        book.current?.scrollIntoView({ block: "start" });
    });
  }
  return (
    <div className="guide-page">
      <header>
        <Link to="/" className="guide-logo">
          Orumi
        </Link>
        <ThemeToggle />
        <Link to="/meet" className="ink-button">
          <Video size={16} /> Open meeting room
        </Link>
      </header>
      <main>
        <div className="guide-hero">
          <Garden />
          <Garden right />
          <h1>
            How can we <em>help?</em>
          </h1>
          <div className="guide-search">
            <Search size={20} />
            <input
              aria-label="Search help"
              placeholder="Search guides and shortcuts"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearch("");
                if (e.key === "Enter" && guide) {
                  window.location.hash = guide.id;
                  openGuide();
                }
              }}
            />
            {search && (
              <button aria-label="Clear search" onClick={() => setSearch("")}>
                <X size={18} />
              </button>
            )}
          </div>
        </div>
        <div className="guide-book" ref={book}>
          <nav aria-label="Help topics">
            <strong aria-live="polite">
              {search.trim()
                ? matches.length +
                  (matches.length === 1 ? " result" : " results")
                : "Help centre"}
            </strong>
            <div>
              {matches.map(({ id, name, icon: Icon }) => (
                <Link
                  key={id}
                  to={"/help#" + id}
                  aria-current={id === guide?.id ? "page" : undefined}
                  onClick={openGuide}
                >
                  <Icon size={18} />
                  {name}
                </Link>
              ))}
            </div>
          </nav>
          <article tabIndex={-1} ref={article}>
            {guide ? (
              <>
                <h2>{guide.title}</h2>
                <p>{guide.intro}</p>
                <HelpDemo key={guide.id} topic={guide.id} />
                <ol>
                  {guide.steps.map(([title, body]) => (
                    <li key={title}>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </li>
                  ))}
                </ol>
                <Link className="ink-button" to={guide.link}>
                  {guide.action}
                  <ArrowRight size={16} />
                </Link>
              </>
            ) : (
              <>
                <h2>No matching guide</h2>
                <p>Try “Drive”, “microphone” or “captions”.</p>
                <button className="ink-button" onClick={() => setSearch("")}>
                  Show all guides
                </button>
              </>
            )}
          </article>
        </div>
      </main>
      <footer>
        <Link to="/dashboard">Dashboard</Link>
        <Link to="/privacy">Privacy Policy</Link>
        <Link to="/terms">Terms of Service</Link>
      </footer>
    </div>
  );
}
