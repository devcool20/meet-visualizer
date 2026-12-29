export type Rgb = [number, number, number];

export interface DissolveOptions {
  /** Container coordinate origin offset (canvas left/top relative to viewport). */
  canvasPadLeft: number;
  canvasPadTop: number;
  canvasPadRight: number;
  canvasPadBottom: number;
  /** Real DOM element wrapping the lead phrase. */
  leadEl: HTMLElement;
  /** Real DOM element wrapping the accent phrase. */
  accentEl: HTMLElement;
  /** Outer tight box containing both phrases. */
  stageEl: HTMLElement;
  /** Total sweep duration from rightmost pixel to leftmost pixel (ms). */
  sweepMs: number;
  /** Dark mode flag (changes specular highlight handling, never base hue). */
  isDark: boolean;
}

export interface DissolveHandle {
  /** Total duration until the last particle fades out (ms). */
  totalMs: number;
  /** Bounding box of sampled text relative to stageEl. */
  minX: number;
  maxX: number;
  /** Render the dissolve at `elapsedMs` (0..totalMs). */
  render: (elapsedMs: number) => void;
  /** Stop and clear the canvas. */
  clear: () => void;
  /** Release GPU buffers and program. */
  dispose: () => void;
}

interface ParticleArrays {
  count: number;
  origin: Float32Array;
  color: Float32Array;
  trigger: Float32Array;
  params: Float32Array;
  meta: Float32Array;
  minX: number;
  maxX: number;
  maxLifeMs: number;
}

const VERT_SRC = `
attribute vec2 aOrigin;
attribute vec3 aColor;
attribute float aTrigger;
attribute vec4 aParams;
attribute vec4 aMeta;

uniform vec2 uResolution;
uniform float uElapsed;
uniform float uSweepMs;
uniform float uDpr;
uniform float uDark;

varying vec3 vColor;
varying float vAlpha;
varying float vGlint;
varying float vFacet;
varying float vAngle;
varying float vKind;

void main() {
  float lifeMs = aParams.x * 1000.0;
  float startMs = aTrigger * uSweepMs;
  float age = uElapsed - startMs;

  if (age <= 0.0 || age >= lifeMs) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vColor = aColor;
    vGlint = 0.0;
    vFacet = 0.0;
    vAngle = 0.0;
    vKind = 0.0;
    return;
  }

  float p = clamp(age / lifeMs, 0.0, 1.0);
  float ageSec = age * 0.001;
  float phase = aMeta.x;
  float spin = aMeta.y;
  float curlFreq = aMeta.z;
  float kind = aMeta.w;

  // Smooth air-drag transport: brisk lift off the stroke, soft controlled settle.
  float ease = 1.0 - pow(1.0 - p, 2.25);
  float swirlRamp = smoothstep(0.0, 0.28, p) * (1.0 - 0.18 * p);

  float wx = sin(p * 4.4 * curlFreq + phase * 6.2831853 + aOrigin.y * 0.045) * 9.0
           + cos(p * 7.1 + phase * 11.4) * 3.2;
  float wy = cos(p * 3.9 * curlFreq + phase * 5.13 + aOrigin.x * 0.032) * 10.5
           + sin(p * 6.6 + phase * 9.2) * 3.0;

  vec2 pos = aOrigin + vec2(aParams.y * ease + wx * swirlRamp, aParams.z * ease + wy * swirlRamp);

  // Subtle tumbling facet glint simulating flat metallic/mineral glitter catching light.
  float tumble = cos(ageSec * spin + phase * 6.2831853);
  float facet = abs(tumble);
  float sparkleOsc = 0.5 + 0.5 * sin(ageSec * 18.0 + phase * 43.0);
  float birthFlash = exp(-ageSec * 15.0) * smoothstep(0.55, 0.9, kind);
  float glint = clamp(pow(facet, 6.0) * (0.35 + 0.65 * sparkleOsc) + birthFlash * 0.85, 0.0, 1.35);

  // Controlled fade-in at release and silky fade-out near end of life.
  float fadeIn = smoothstep(0.0, 0.055, p);
  float fadeOut = pow(1.0 - p, 1.55);
  float alpha = fadeIn * fadeOut;

  // Glitter flakes breathe slightly in size when catching light; dust gently shrinks.
  float sizeScale = kind >= 0.87
    ? (0.76 + 0.62 * glint) * (1.0 - 0.32 * p)
    : kind >= 0.66
      ? (0.84 + 0.38 * glint) * (1.0 - 0.26 * p)
      : (1.0 - 0.28 * p);

  vec2 clip = (pos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = max(1.0, aParams.w * sizeScale * uDpr);

  vColor = aColor;
  vAlpha = alpha;
  vGlint = glint;
  vFacet = facet;
  vAngle = phase * 6.2831853 + ageSec * spin * 0.42;
  vKind = kind;
}
`;

const FRAG_SRC = `
precision mediump float;

uniform float uDark;

varying vec3 vColor;
varying float vAlpha;
varying float vGlint;
varying float vFacet;
varying float vAngle;
varying float vKind;

void main() {
  if (vAlpha <= 0.002) discard;

  vec2 uv = gl_PointCoord - 0.5;
  float ca = cos(vAngle);
  float sa = sin(vAngle);
  vec2 p = vec2(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);
  float r2 = dot(uv, uv);

  float shape = 0.0;
  if (vKind >= 0.87) {
    // Delicate rotated 4-point crystalline star glint with pinhead core.
    float rx = exp(-abs(p.y) * 20.0) * exp(-abs(p.x) * 4.0);
    float ry = exp(-abs(p.x) * 20.0) * exp(-abs(p.y) * 4.0);
    float pin = exp(-r2 * 36.0);
    float soft = exp(-r2 * 9.0) * 0.24;
    shape = clamp(pin + (rx + ry) * 0.78 + soft, 0.0, 1.0) * (0.56 + 0.96 * vGlint);
  } else if (vKind >= 0.66) {
    // Tumbling micro-glitter diamond facet.
    float squash = 1.0 + (1.0 - vFacet) * 2.1;
    float d = abs(p.x) * squash + abs(p.y);
    float edge = smoothstep(0.46, 0.06, d);
    float core = exp(-r2 * 26.0) * 0.48;
    shape = clamp(edge * 0.88 + core, 0.0, 1.0) * (0.62 + 0.82 * vGlint);
  } else {
    // Ultra-fine velvety ink dust bokeh grain.
    float core = exp(-r2 * 18.0);
    float halo = exp(-r2 * 6.5) * 0.36;
    shape = clamp(core * 0.92 + halo, 0.0, 1.0) * (0.85 + 0.35 * vGlint);
  }

  float a = clamp(shape * vAlpha, 0.0, 1.0);
  if (a <= 0.004) discard;

  // Preserve the exact text hue strictly in both themes.
  vec3 rgb;
  if (uDark > 0.5) {
    rgb = min(vec3(1.0), vColor * (1.0 + vGlint * 0.55));
  } else {
    rgb = min(vec3(1.0), vColor * (1.0 + vGlint * 0.08));
  }

  gl_FragColor = vec4(rgb * a, a);
}
`;

function parseCssColor(css: string): Rgb {
  const m = css.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (!m) return [0.96, 0.96, 0.97];
  return [
    Math.min(1, Math.max(0, Number(m[1]) / 255)),
    Math.min(1, Math.max(0, Number(m[2]) / 255)),
    Math.min(1, Math.max(0, Number(m[3]) / 255)),
  ];
}

function seeded(i: number, salt: number): number {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Rasterize a DOM span's real character positions into an offscreen mask canvas. */
function rasterizeSpan(
  el: HTMLElement,
  stageRect: DOMRect,
  sampleScale: number,
  targetW: number,
  targetH: number,
): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = Math.max(1, Math.ceil(targetW * sampleScale));
  off.height = Math.max(1, Math.ceil(targetH * sampleScale));
  const ctx = off.getContext("2d", { willReadFrequently: true });
  if (!ctx) return off;

  const cs = getComputedStyle(el);
  ctx.scale(sampleScale, sampleScale);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const metrics = ctx.measureText("Hg");
  const fontSize = parseFloat(cs.fontSize) || 22;
  const ascent = metrics.fontBoundingBoxAscent ?? fontSize * 0.8;
  const descent = metrics.fontBoundingBoxDescent ?? fontSize * 0.2;
  const fontHeight = ascent + descent;

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (!ch || ch === " " || ch === "\u00a0" || ch === "\n") continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const halfLead = (rect.height - fontHeight) / 2;
      const x = rect.left - stageRect.left;
      const y = rect.top - stageRect.top + halfLead + ascent;
      ctx.fillText(ch, x, y);
    }
  }
  return off;
}

function collectPixels(
  canvas: HTMLCanvasElement,
  sampleScale: number,
  color: Rgb,
  stride: number,
  out: Array<{ x: number; y: number; color: Rgb; alpha: number }>,
) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const a = data[(y * width + x) * 4 + 3];
      if (a < 48) continue;
      out.push({
        x: x / sampleScale,
        y: y / sampleScale,
        color,
        alpha: a / 255,
      });
    }
  }
}

function sampleParticles(opts: DissolveOptions): ParticleArrays {
  const stageRect = opts.stageEl.getBoundingClientRect();
  const w = Math.max(1, stageRect.width);
  const h = Math.max(1, stageRect.height);
  const sampleScale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

  const leadColor = parseCssColor(getComputedStyle(opts.leadEl).color);
  const accentColor = parseCssColor(getComputedStyle(opts.accentEl).color);

  const leadCanvas = rasterizeSpan(opts.leadEl, stageRect, sampleScale, w, h);
  const accentCanvas = rasterizeSpan(opts.accentEl, stageRect, sampleScale, w, h);

  const raw: Array<{ x: number; y: number; color: Rgb; alpha: number }> = [];
  const stride = sampleScale >= 1.5 ? 2 : 1;
  collectPixels(leadCanvas, sampleScale, leadColor, stride, raw);
  collectPixels(accentCanvas, sampleScale, accentColor, stride, raw);

  // Target lush, fine density without blowing mobile GPU budgets.
  const isNarrow = w < 520;
  const maxParticles = isNarrow ? 3000 : 4800;
  let chosen = raw;
  if (raw.length > maxParticles) {
    const step = raw.length / maxParticles;
    chosen = [];
    for (let i = 0; i < maxParticles; i++) {
      chosen.push(raw[Math.min(raw.length - 1, Math.floor(i * step))]);
    }
  }

  let minX = w;
  let maxX = 0;
  for (let i = 0; i < chosen.length; i++) {
    const px = chosen[i].x;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
  }
  if (chosen.length === 0) {
    minX = 0;
    maxX = w;
  }
  const spanX = Math.max(1, maxX - minX);
  const driftScale = isNarrow ? 0.72 : 1.0;

  const count = chosen.length;
  const origin = new Float32Array(count * 2);
  const color = new Float32Array(count * 3);
  const trigger = new Float32Array(count);
  const params = new Float32Array(count * 4);
  const meta = new Float32Array(count * 4);
  let maxLifeMs = 900;

  for (let i = 0; i < count; i++) {
    const pt = chosen[i];
    const r1 = seeded(i, 1);
    const r2 = seeded(i, 2);
    const r3 = seeded(i, 3);
    const r4 = seeded(i, 4);
    const r5 = seeded(i, 5);
    const r6 = seeded(i, 6);
    const r7 = seeded(i, 7);

    // Slight sub-pixel jitter breaks rigid grid aliasing.
    const jx = (r1 - 0.5) * 1.1;
    const jy = (r2 - 0.5) * 1.1;
    origin[i * 2] = pt.x + opts.canvasPadLeft + jx;
    origin[i * 2 + 1] = pt.y + opts.canvasPadTop + jy;

    // Strictly preserve source span RGB.
    color[i * 3] = pt.color[0];
    color[i * 3 + 1] = pt.color[1];
    color[i * 3 + 2] = pt.color[2];

    // Right-to-left sweep with subtle organic wave so ink peels tightly off each stroke.
    const baseT = 1 - (pt.x - minX) / spanX;
    const wave = Math.sin(pt.y * 0.085) * 0.014;
    const jitter = (r3 - 0.5) * 0.024;
    trigger[i] = Math.min(1, Math.max(0, baseT + wave + jitter));

    const kind = r7;
    // Controlled propagation: enough to read as a graceful plume, tight to the line.
    const lifeSec = kind >= 0.87 ? 0.66 + r4 * 0.24 : 0.58 + r4 * 0.28;
    if (lifeSec * 1000 > maxLifeMs) maxLifeMs = lifeSec * 1000;

    // Trail softly rightward behind the leftward sweep + tight gentle lift/fan.
    const driftX = (18 + r5 * 30) * driftScale;
    const driftY = (-28 + r6 * 40) * driftScale;

    let sizePx: number;
    if (kind >= 0.87) {
      sizePx = 5.2 + r1 * 3.4; // crisp 4-point star glint
    } else if (kind >= 0.66) {
      sizePx = 2.7 + r2 * 2.2; // tumbling glitter flake
    } else {
      sizePx = 1.45 + r3 * 1.7; // fine ink bokeh dust
    }

    params[i * 4] = lifeSec;
    params[i * 4 + 1] = driftX;
    params[i * 4 + 2] = driftY;
    params[i * 4 + 3] = sizePx;

    meta[i * 4] = r4; // phase
    meta[i * 4 + 1] = (r5 > 0.5 ? 1 : -1) * (2.6 + r6 * 5.4); // spin rad/s
    meta[i * 4 + 2] = 0.75 + r1 * 0.75; // curl freq
    meta[i * 4 + 3] = kind;
  }

  return { count, origin, color, trigger, params, meta, minX, maxX, maxLifeMs };
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createWebGLDissolve(
  canvas: HTMLCanvasElement,
  data: ParticleArrays,
  opts: DissolveOptions,
  widthCss: number,
  heightCss: number,
): DissolveHandle | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(widthCss * dpr));
  canvas.height = Math.max(1, Math.round(heightCss * dpr));

  gl.useProgram(program);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const buffers: WebGLBuffer[] = [];
  const bindAttr = (name: string, arr: Float32Array, size: number) => {
    const loc = gl.getAttribLocation(program, name);
    const buf = gl.createBuffer();
    if (!buf || loc < 0) return;
    buffers.push(buf);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };

  bindAttr("aOrigin", data.origin, 2);
  bindAttr("aColor", data.color, 3);
  bindAttr("aTrigger", data.trigger, 1);
  bindAttr("aParams", data.params, 4);
  bindAttr("aMeta", data.meta, 4);

  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uElapsed = gl.getUniformLocation(program, "uElapsed");
  const uSweepMs = gl.getUniformLocation(program, "uSweepMs");
  const uDpr = gl.getUniformLocation(program, "uDpr");
  const uDark = gl.getUniformLocation(program, "uDark");

  gl.uniform2f(uResolution, widthCss, heightCss);
  gl.uniform1f(uSweepMs, opts.sweepMs);
  gl.uniform1f(uDpr, dpr);
  gl.uniform1f(uDark, opts.isDark ? 1.0 : 0.0);

  const totalMs = opts.sweepMs + data.maxLifeMs;

  return {
    totalMs,
    minX: data.minX,
    maxX: data.maxX,
    render(elapsedMs: number) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (data.count === 0) return;
      gl.uniform1f(uElapsed, elapsedMs);
      gl.drawArrays(gl.POINTS, 0, data.count);
    },
    clear() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    dispose() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const b of buffers) gl.deleteBuffer(b);
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
    },
  };
}

function createCanvas2DFallback(
  canvas: HTMLCanvasElement,
  data: ParticleArrays,
  opts: DissolveOptions,
  widthCss: number,
  heightCss: number,
): DissolveHandle | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(widthCss * dpr));
  canvas.height = Math.max(1, Math.round(heightCss * dpr));
  const totalMs = opts.sweepMs + data.maxLifeMs;
  const cssColors = new Array<string>(data.count);
  for (let i = 0; i < data.count; i++) {
    const r = Math.round(data.color[i * 3] * 255);
    const g = Math.round(data.color[i * 3 + 1] * 255);
    const b = Math.round(data.color[i * 3 + 2] * 255);
    cssColors[i] = `rgb(${r},${g},${b})`;
  }

  return {
    totalMs,
    minX: data.minX,
    maxX: data.maxX,
    render(elapsedMs: number) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, widthCss, heightCss);
      for (let i = 0; i < data.count; i++) {
        const lifeMs = data.params[i * 4] * 1000;
        const age = elapsedMs - data.trigger[i] * opts.sweepMs;
        if (age <= 0 || age >= lifeMs) continue;
        const p = age / lifeMs;
        const ease = 1 - Math.pow(1 - p, 2.25);
        const phase = data.meta[i * 4];
        const curlFreq = data.meta[i * 4 + 2];
        const kind = data.meta[i * 4 + 3];
        const swirlRamp = Math.min(1, p / 0.28) * (1 - 0.18 * p);
        const ox = data.origin[i * 2];
        const oy = data.origin[i * 2 + 1];
        const wx = Math.sin(p * 4.4 * curlFreq + phase * 6.283 + oy * 0.045) * 8.5;
        const wy = Math.cos(p * 3.9 * curlFreq + phase * 5.13 + ox * 0.032) * 9.5;
        const x = ox + data.params[i * 4 + 1] * ease + wx * swirlRamp;
        const y = oy + data.params[i * 4 + 2] * ease + wy * swirlRamp;
        const fadeIn = Math.min(1, p / 0.055);
        const alpha = fadeIn * Math.pow(1 - p, 1.55);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = cssColors[i];
        if (kind >= 0.87) {
          const s = (data.params[i * 4 + 3] * 0.65) * (1 - 0.3 * p);
          ctx.beginPath();
          ctx.moveTo(x, y - s);
          ctx.lineTo(x + s * 0.25, y - s * 0.25);
          ctx.lineTo(x + s, y);
          ctx.lineTo(x + s * 0.25, y + s * 0.25);
          ctx.lineTo(x, y + s);
          ctx.lineTo(x - s * 0.25, y + s * 0.25);
          ctx.lineTo(x - s, y);
          ctx.lineTo(x - s * 0.25, y - s * 0.25);
          ctx.closePath();
          ctx.fill();
        } else {
          const r = data.params[i * 4 + 3] * 0.36 * (1 - 0.28 * p);
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.6, r), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
    clear() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    dispose() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

/**
 * Create a right-to-left glittery particle dissolve synchronized with the
 * real rendered characters of `leadEl` and `accentEl`.
 * Uses a custom premultiplied-alpha WebGL GLSL shader, falling back cleanly
 * to Canvas 2D if WebGL is unavailable.
 */
export function createTaglineDissolve(
  canvas: HTMLCanvasElement,
  opts: DissolveOptions,
): DissolveHandle | null {
  const rect = opts.stageEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const widthCss = rect.width + opts.canvasPadLeft + opts.canvasPadRight;
  const heightCss = rect.height + opts.canvasPadTop + opts.canvasPadBottom;
  const data = sampleParticles(opts);
  return (
    createWebGLDissolve(canvas, data, opts, widthCss, heightCss) ??
    createCanvas2DFallback(canvas, data, opts, widthCss, heightCss)
  );
}
