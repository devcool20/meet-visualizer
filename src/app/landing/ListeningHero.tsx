import { useEffect, useRef, useState } from "react";
import { ArrowDown, AudioLines, Mic, Send, Square } from "lucide-react";
import type { SpeechRecognitionCtor, SpeechRecognitionLike } from "../meet/hooks/useStashLiveCards";
import { GardenAnimal } from "./GardenAnimals";
import { Waveform } from "./SignalArt";
import { useSceneActive } from "./useSceneActive";

export default function ListeningHero() {
  const { ref, active, visible, seen } = useSceneActive<HTMLDivElement>();
  const [phase, setPhase] = useState<"idle" | "listening" | "answer">("idle"),
    [text, setText] = useState(""),
    [thought, setThought] = useState(""),
    [message, setMessage] = useState("Press the button, or type a thought below.");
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
  useEffect(() => () => stop(), []);
  useEffect(() => {
    if (seen && !visible && phase === "listening") {
      stop();
      setPhase("idle");
      setMessage("Listening stopped. Press again when you are ready.");
    }
  }, [visible, phase, seen]);
  function answer(value: string) {
    stop();
    const phrase = value.trim();
    if (!phrase) {
      setPhase("idle");
      setMessage("Try a short thought, such as “nine days to build.”");
      return;
    }
    heard.current = true;
    setText(phrase);
    setThought(phrase);
    setPhase("answer");
    setMessage("Your thought has found a shape. Try another.");
  }
  async function listen() {
    if (phase === "listening") {
      answer(text);
      return;
    }
    stop();
    heard.current = false;
    setText("");
    setMessage("Allow the microphone, then say a short thought.");
    setPhase("listening");
    const attempt = session.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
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
        const energy = Math.sqrt(bytes.reduce((sum, n) => sum + (n - 128) ** 2, 0) / bytes.length) / 35;
        ref.current?.style.setProperty("--voice-level", String(Math.min(1, Math.max(0.12, energy))));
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
        const phrase = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(
          " ",
        );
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
      setMessage("Microphone unavailable. Type a thought to try the instrument.");
    }
  }
  const kind = /shape|draw|sketch|triangle/i.test(thought)
    ? "sketch"
    : /bird|fly|elephant|idea/i.test(thought)
      ? "character"
      : "card";
  return (
    <div className="listening-hero" ref={ref} data-phase={phase} data-active={active}>
      <section id="about" className="sr-wrap sr-hero">
        <div className="sr-hero-copy">
          <p className="sr-label">
            <AudioLines /> Meeting instruments
          </p>
          <h1>
            Give the room
            <br />
            <span>an answer.</span>
          </h1>
          <p className="sr-lede">
            Bring the right fact into the conversation, with its source close at hand.
          </p>
          <div className="sr-actions">
            <a href="#demo" className="sr-primary">
              See a meeting unfold <ArrowDown />
            </a>
          </div>
        </div>
        <figure className="sr-plate listening-plate">
          <div className="sr-hero-bird">
            <GardenAnimal kind="bird" />
          </div>
          <div className="sr-plate-head">
            <span>
              <span className="sr-index-square" />
              The listening instrument
            </span>
            <span>Voice → idea</span>
          </div>
          <div className="sr-horn-stage">
            <img
              src="/signal/listening-horn.svg"
              width="555"
              height="405"
              alt="An engraved listening horn turning input into a visible idea."
            />
            <svg className="hero-thought-route" viewBox="0 0 555 405" aria-hidden="true">
              <path d="M55 270C120 275 132 230 190 214S300 165 382 113 478 110 504 51" />
              {[0, 1, 2, 3].map((i) => (
                <circle
                  key={i}
                  className="hero-thought-dot"
                  r={i === 3 ? 4 : 3}
                  style={{ animationDelay: i * 0.22 + "s" }}
                />
              ))}
            </svg>
            {phase === "answer" && (
              <div key={thought} className={"hero-output hero-output-" + kind}>
                {kind === "character" ? (
                  <GardenAnimal kind="bird" />
                ) : kind === "sketch" ? (
                  <svg viewBox="0 0 100 80" aria-label="Sketch turned into a solid" role="img">
                    <path d="m15 58 32-47 25 15-32 47z" fill="#bed9c1" stroke="#506b57" />
                    <path d="m40 73 32-47 17 44z" fill="#81a28c" stroke="#506b57" />
                  </svg>
                ) : (
                  <>
                    <span>Thought captured</span>
                    <strong>{/nine|9/i.test(thought) ? "9 days" : "An idea, in view."}</strong>
                    <p>{thought.slice(0, 70)}</p>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="listening-controls">
            <button
              className="listen-button"
              type="button"
              aria-pressed={phase === "listening"}
              onClick={() => void listen()}
            >
              {phase === "listening" ? <Square /> : <Mic />}
              {phase === "listening" ? "Finish listening" : "Press me and speak"}
            </button>
            <button
              className="listen-example"
              type="button"
              onClick={() => answer("Nine days to build the next prototype.")}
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
            <label htmlFor="hero-thought">Or type a thought</label>
            <div>
              <input
                id="hero-thought"
                value={text}
                maxLength={140}
                onChange={(e) => setText(e.target.value)}
                placeholder="An idea, a question, a shape…"
              />
              <button aria-label="Send thought" type="submit" disabled={!text.trim()}>
                <Send />
              </button>
            </div>
          </form>
          <figcaption className="listening-status" role="status">
            {message}
          </figcaption>
        </figure>
      </section>
      <div className="sr-frequency">
        <div className="sr-wrap">
          <span>{phase === "listening" ? "Microphone input" : "Listening instrument"}</span>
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
