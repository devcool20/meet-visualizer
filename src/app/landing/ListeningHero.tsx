import { useEffect, useRef, useState } from "react";
import { ArrowDown, AudioLines, Mic, Send, Square, X } from "lucide-react";
import type {
  SpeechRecognitionCtor,
  SpeechRecognitionLike,
} from "../meet/hooks/useStashLiveCards";
import { meetingApiBase } from "../meet/lib/meeting-url";
import { parseCardSpec, type CardSpec } from "@stash/card-spec";
import { InstrumentScene } from "./InstrumentScene";
import { HeroMessenger } from "./HeroMessenger";
import "./hero-refinement.css";
import "./motion-print.css";
import { Waveform } from "./SignalArt";
import { useSceneActive } from "./useSceneActive";

export default function ListeningHero() {
  const [card, setCard] = useState<CardSpec | null>(null);
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const { ref, active, visible, seen } = useSceneActive<HTMLDivElement>();
  const [phase, setPhase] = useState<
      "idle" | "listening" | "generating" | "answer" | "error"
    >("idle"),
    [text, setText] = useState(""),
    [message, setMessage] = useState("Use your microphone or send a question.");
  const resources = useRef<{
    stream: MediaStream | null;
    audio: AudioContext | null;
    recognition: SpeechRecognitionLike | null;
    frame: number;
  }>({ stream: null, audio: null, recognition: null, frame: 0 });
  const heard = useRef(false),
    session = useRef(0);
  function stop() {
    session.current++;
    const r = resources.current;
    cancelAnimationFrame(r.frame);
    r.stream?.getTracks().forEach((t) => t.stop());
    r.stream = null;
    if (r.audio) {
      void r.audio.close();
      r.audio = null;
    }
    if (r.recognition) {
      r.recognition.onend = null;
      r.recognition.onresult = null;
      r.recognition.onerror = null;
      r.recognition.stop();
      r.recognition = null;
    }
    ref.current?.style.setProperty("--voice-level", ".12");
  }
  useEffect(
    () => () => {
      generation.current++;
      pending.current?.abort();
      stop();
    },
    [],
  );
  useEffect(() => {
    if (seen && !visible && phase === "listening") {
      stop();
      setPhase("idle");
      setMessage("Listening stopped. Press again when you are ready.");
    }
  }, [visible, phase, seen]);
  async function answer(value: string) {
    stop();
    const phrase = value.trim();
    if (!phrase) {
      setPhase("idle");
      setMessage("Say or type a question to begin.");
      return;
    }
    heard.current = true;
    const request = ++generation.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const notice = window.setTimeout(() => {
      if (request === generation.current)
        setMessage("Still waiting for the answer. You can leave this open.");
    }, 8_000);
    const deadline = window.setTimeout(() => controller.abort(), 75_000);
    setText(phrase);
    setCard(null);
    setPhase("generating");
    setMessage("Finding a detail for your card…");
    try {
      const response = await fetch(
        meetingApiBase() + "/api/demo/generate-card",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: phrase }),
          signal: controller.signal,
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.message ?? "Could not find an answer. Try again.",
        );
      if (request !== generation.current) return;
      const parsed = parseCardSpec(result.card);
      if (!parsed.ok)
        throw new Error("The answer could not be displayed. Please try again.");
      setCard(parsed.value);
      setPhase("answer");
      setMessage("Your card is ready.");
    } catch (error) {
      if (request !== generation.current) return;
      setPhase("error");
      setMessage(
        controller.signal.aborted
          ? "The instrument took too long to answer. Please try again."
          : error instanceof Error
            ? error.message
            : "Could not find an answer. Try again.",
      );
    } finally {
      clearTimeout(notice);
      clearTimeout(deadline);
      if (pending.current === controller) pending.current = null;
    }
  }
  async function listen() {
    if (phase === "listening") {
      answer(text);
      return;
    }
    stop();
    generation.current++;
    pending.current?.abort();
    setCard(null);
    heard.current = false;
    setText("");
    setMessage("Allow the microphone, then say a short thought.");
    setPhase("listening");
    const attempt = session.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      if (attempt !== session.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      resources.current.stream = stream;
      const audio = new AudioContext();
      resources.current.audio = audio;
      await audio.resume();
      if (attempt !== session.current) return;
      const analyser = audio.createAnalyser();
      analyser.fftSize = 256;
      audio.createMediaStreamSource(stream).connect(analyser);
      const bytes = new Uint8Array(analyser.frequencyBinCount);
      function sample() {
        analyser.getByteTimeDomainData(bytes);
        const energy =
          Math.sqrt(
            bytes.reduce((sum, n) => sum + (n - 128) ** 2, 0) / bytes.length,
          ) / 35;
        ref.current?.style.setProperty(
          "--voice-level",
          String(Math.min(1, Math.max(0.12, energy))),
        );
        resources.current.frame = requestAnimationFrame(sample);
      }
      sample();
      const browser = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const Ctor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
      if (!Ctor) {
        setMessage(
          "Microphone active. Speech transcription is unavailable here. Type a thought and send it.",
        );
        return;
      }
      const recognition = new Ctor();
      resources.current.recognition = recognition;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.onresult = (e) => {
        const phrase = Array.from(
          { length: e.results.length },
          (_, i) => e.results[i][0].transcript,
        ).join(" ");
        setText(phrase);
        if (e.results[e.results.length - 1].isFinal) {
          heard.current = true;
          answer(phrase);
        }
      };
      recognition.onerror = (e) => {
        stop();
        setPhase("idle");
        setMessage(
          e.error === "not-allowed"
            ? "Microphone access was blocked. You can type your thought instead."
            : "Speech input paused. Type a thought below to try the instrument.",
        );
      };
      recognition.onend = () => {
        if (!heard.current) {
          stop();
          setPhase("idle");
          setMessage("No phrase captured. Try again or type below.");
        }
      };
      recognition.start();
      setMessage("Listening. Say a short thought.");
    } catch {
      stop();
      setPhase("idle");
      setMessage(
        "Microphone unavailable. Type a thought to try the instrument.",
      );
    }
  }
  return (
    <div
      className="listening-hero"
      ref={ref}
      data-phase={phase}
      data-active={active}
    >
      <div className="hero-flight-field">
        <HeroMessenger active={active} />
        <section id="about" className="sr-wrap sr-hero">
          <div className="sr-hero-copy">
            <p className="sr-label">
              <AudioLines /> Meeting instruments
            </p>
            <h1>
              <span className="room-line">Give the room</span>{" "}
              <span className="answer-line">an answer.
                <svg aria-hidden="true" viewBox="0 0 340 32" fill="none">
                  <path pathLength="1" d="M3 22 Q75 9 164 14 T237 16 L243 16 247 11 251 20 256 5 261 26 266 9 271 18 275 14 280 16 Q310 17 330 19" />
                  <path pathLength="1" d="M316 10l16 9-16 6" />
                </svg>
              </span>
            </h1>
            <p className="sr-lede">
              Ask a question out loud. Stash turns your meeting notes and reports into visual answers while you talk.
            </p>
            <div className="sr-actions">
              <a href="#demo" className="sr-primary cta-ink" data-intro={seen}>
                See a meeting unfold <ArrowDown />
              </a>
            </div>
          </div>
          <figure className="sr-plate listening-plate">
            <div className="sr-plate-head">
              <span>
                <span className="sr-index-square" />
                The listening instrument
              </span>
              <span>Voice → idea</span>
            </div>
            <InstrumentScene phase={phase} card={card} active={active} />
            <div className="listening-controls">
              <button
                className="listen-button"
                type="button"
                disabled={phase === "generating"}
                aria-pressed={phase === "listening"}
                onClick={() => void listen()}
              >
                {phase === "listening" ? <Square /> : <Mic />}
                {phase === "listening"
                  ? "Finish listening"
                  : "Ask by voice"}
              </button>
              <button
                className="listen-example"
                type="button"
                disabled={phase === "generating"}
                onClick={() => answer("Ginkgo biloba")}
              >
                Try an example ↗
              </button>
            </div>
            <form
              className="listening-input"
              onSubmit={(e) => {
                e.preventDefault();
                answer(text);
              }}
            >
              <label htmlFor="hero-thought">Or type a question</label>
              <div>
                <input
                  id="hero-thought"
                  value={text}
                  maxLength={140}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={event => {
                    if (event.key === "Escape" && phase !== "listening") setText("");
                  }}
                  placeholder="What is a ginkgo?"
                />
                {text && phase !== "listening" && <button type="button" aria-label="Clear question" onClick={event => {
                  setText("");
                  event.currentTarget.form?.querySelector("input")?.focus();
                }}><X /></button>}
                <button
                  aria-label="Send thought"
                  type="submit"
                  disabled={!text.trim() || phase === "generating"}
                >
                  <Send />
                </button>
              </div>
            </form>
            <figcaption className="listening-status" role="status">
              {message}
            </figcaption>
          </figure>
        </section>
      </div>
      <div className="sr-frequency">
        <div className="sr-wrap">
          <span>
            {phase === "listening"
              ? "Microphone input"
              : "Listening instrument"}
          </span>
          <div className="sr-track" aria-hidden="true">
            <Waveform />
            <i />
          </div>
          <span>
            {phase === "listening"
              ? "Listening live"
              : phase === "answer"
                ? "Thought captured"
                : "Ready when you are"}
          </span>
        </div>
      </div>
    </div>
  );
}
