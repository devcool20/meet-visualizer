import { meetingWsUrl } from './meeting-url';

const formats = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];
const START_TIMEOUT_MS = 6000;
const FINISH_TIMEOUT_MS = 1800;

function recordingFormat() {
  return typeof MediaRecorder !== 'undefined' && formats.find(format => MediaRecorder.isTypeSupported(format));
}

export function canStreamSpeech() {
  return !!recordingFormat();
}

export function startDeepgramSpeech(options: {
  token: string;
  track: MediaStreamTrack;
  language: string;
  terms: string[];
  onReady: () => void;
  onTranscript: (text: string) => void;
  onComplete: (text: string) => void;
  onError: (started: boolean) => void;
}): (submit: boolean) => void {
  const mimeType = recordingFormat();
  if (!mimeType) throw new Error('Opus recording is unavailable');
  const recorder = new MediaRecorder(new MediaStream([options.track]), { mimeType, audioBitsPerSecond: 32_000 });
  const ws = new WebSocket(`${meetingWsUrl()}/speech`);
  const queued: Blob[] = [];
  const finalized = new Map<number, string>();
  let interim = '';
  let ready = false;
  let recorderStopped = false;
  let finishing = false;
  let closed = false;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let flush: ReturnType<typeof setTimeout> | undefined;
  const startup = setTimeout(fail, START_TIMEOUT_MS);

  function close() {
    closed = true;
    clearTimeout(startup);
    clearTimeout(silence);
    clearTimeout(flush);
    queued.length = 0;
    if (recorder.state !== 'inactive') recorder.stop();
    // The track belongs to the meeting. Stopping it here would mute the call.
    ws.close();
  }
  function transcript() {
    const segments = [...finalized].sort(([a], [b]) => a - b).map(([, text]) => text);
    return [...segments, interim].filter(Boolean).join(' ');
  }
  function complete() {
    if (closed) return;
    const text = transcript();
    close();
    options.onComplete(text);
  }
  function fail() {
    if (closed) return;
    if (finishing && transcript()) { complete(); return; }
    close();
    options.onError(ready);
  }
  function send(data: Blob | string) {
    if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 256 * 1024) { fail(); return; }
    ws.send(data);
  }
  function stop(submit: boolean) {
    if (closed) return;
    if (!submit) { close(); return; }
    if (finishing) return;
    finishing = true;
    clearTimeout(silence);
    if (recorder.state !== 'inactive') recorder.stop();
    if (ready && recorderStopped) finishStream();
  }
  function finishStream() {
    flush = setTimeout(complete, FINISH_TIMEOUT_MS);
    send('finish');
  }

  recorder.ondataavailable = ({ data }) => {
    if (closed || !data.size) return;
    if (ready) send(data);
    else queued.push(data);
  };
  // MediaRecorder emits its last audio chunk before this event.
  recorder.onstop = () => {
    recorderStopped = true;
    if (!closed && finishing && ready) finishStream();
  };
  recorder.onerror = fail;
  ws.onopen = () => send(JSON.stringify({ token: options.token, language: options.language, terms: options.terms }));
  ws.onerror = fail;
  ws.onclose = () => { if (finishing && ready) complete(); else fail(); };
  ws.onmessage = ({ data }) => {
    if (closed || typeof data !== 'string') return;
    let result: {
      type?: string;
      start?: number;
      is_final?: boolean;
      speech_final?: boolean;
      channel?: { alternatives?: { transcript?: string }[] };
    };
    try { result = JSON.parse(data); } catch { fail(); return; }
    if (result.type === 'ready') {
      ready = true;
      clearTimeout(startup);
      for (const chunk of queued.splice(0)) send(chunk);
      if (closed) return;
      options.onReady();
      if (finishing && recorderStopped) finishStream();
      if (!finishing) silence = setTimeout(() => stop(true), 10_000);
    } else if (result.type === 'Results') {
      const text = result.channel?.alternatives?.[0]?.transcript?.trim() ?? '';
      if (result.is_final) {
        if (text) finalized.set(result.start ?? finalized.size, text);
        interim = '';
      } else if (text) interim = text;
      if (text) {
        clearTimeout(silence);
        options.onTranscript(transcript());
      }
      if (result.speech_final && transcript()) stop(true);
    } else if (result.type === 'SpeechStarted' && !finishing) {
      // Reset the no-words timer once the service actually detects speech.
      clearTimeout(silence);
      if (!transcript()) silence = setTimeout(() => stop(true), 10_000);
    } else if (result.type === 'done') complete();
    else if (result.type === 'error') fail();
  };

  try { recorder.start(120); } catch (error) { close(); throw error; }
  return stop;
}
