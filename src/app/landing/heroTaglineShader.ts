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
  /** Release GPU buffers, atlas texture, and program. */
  dispose: () => void;
}

interface ParticleArrays {
  count: number;
  origin: Float32Array;
  color: Float32Array;
  trigger: Float32Array;
  params: Float32Array;
  meta: Float32Array;
  glyph: Float32Array;
  atlasChars: string[];
  fontFamily: string;
  fontWeight: string;
  minX: number;
  maxX: number;
  maxLifeMs: number;
}

const ATLAS_GRID = 4; // 4x4 = 16 cells
const CELL_PX = 128; // 512x512 power-of-two texture for crisp mipmaps

const VERT_SRC = `
attribute vec2 aOrigin;
attribute vec3 aColor;
attribute float aTrigger;
attribute vec4 aParams;
attribute vec4 aMeta;
attribute float aGlyph;

uniform vec2 uResolution;
uniform float uElapsed;
uniform float uSweepMs;
uniform float uDpr;

varying vec3 vColor;
varying float vAlpha;
varying float vGlint;
varying float vFacet;
varying float vAngle;
varying float vGlyph;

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
    vGlyph = 0.0;
    return;
  }

  float p = clamp(age / lifeMs, 0.0, 1.0);
  float ageSec = age * 0.001;
  float phase = aMeta.x;
  float spin = aMeta.y;
  float curlFreq = aMeta.z;
  float rotDir = aMeta.w;

  // Smooth air-drag transport: brisk lift off the stroke, soft controlled settle.
  float ease = 1.0 - pow(1.0 - p, 2.25);
  float swirlRamp = smoothstep(0.0, 0.28, p) * (1.0 - 0.16 * p);

  float wx = sin(p * 4.2 * curlFreq + phase * 6.2831853 + aOrigin.y * 0.045) * 9.5
           + cos(p * 6.8 + phase * 11.4) * 3.0;
  float wy = cos(p * 3.7 * curlFreq + phase * 5.13 + aOrigin.x * 0.032) * 10.5
           + sin(p * 6.2 + phase * 9.2) * 2.8;

  vec2 pos = aOrigin + vec2(aParams.y * ease + wx * swirlRamp, aParams.z * ease + wy * swirlRamp);

  // Subtle tumbling facet glint simulating metallic/crystalline shimmer catching light.
  float tumble = cos(ageSec * spin + phase * 6.2831853);
  float facet = abs(tumble);
  float sparkleOsc = 0.5 + 0.5 * sin(ageSec * 15.0 + phase * 43.0);
  float isSparkle = step(9.5, aGlyph) * (1.0 - step(14.5, aGlyph));
  float birthFlash = exp(-ageSec * 13.0) * isSparkle;
  float glint = clamp(pow(facet, 5.5) * (0.35 + 0.65 * sparkleOsc) + birthFlash * 0.9, 0.0, 1.4);

  // Controlled fade-in at release and silky fade-out near end of life.
  float fadeIn = smoothstep(0.0, 0.06, p);
  float fadeOut = pow(1.0 - p, 1.45);
  float alpha = fadeIn * fadeOut;

  // Characters & graphics ease slightly smaller as they dissolve; sparkles breathe.
  float sizeScale = isSparkle > 0.5
    ? (0.78 + 0.44 * glint) * (1.0 - 0.28 * p)
    : (1.0 - 0.22 * p);

  vec2 clip = (pos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = max(1.0, aParams.w * sizeScale * uDpr);

  // Characters tumble gently; shards/stars spin a bit faster.
  float angleAmt = aGlyph < 7.5 ? 0.52 : (aGlyph < 9.5 ? 0.45 : 1.05);
  vColor = aColor;
  vAlpha = alpha;
  vGlint = glint;
  vFacet = facet;
  vAngle = (phase - 0.5) * 0.9 * rotDir + ageSec * spin * 0.34 * angleAmt;
  vGlyph = aGlyph;
}
`;

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uAtlas;
uniform float uDark;

varying vec3 vColor;
varying float vAlpha;
varying float vGlint;
varying float vFacet;
varying float vAngle;
varying float vGlyph;

void main() {
  if (vAlpha <= 0.002) discard;

  vec2 uv = gl_PointCoord - 0.5;
  float ca = cos(vAngle);
  float sa = sin(vAngle);
  vec2 rot = vec2(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);

  // Subtle horizontal squash on faceted flakes (cells 11-12) for 3D tumble feel.
  float isFlake = step(10.5, vGlyph) * (1.0 - step(12.5, vGlyph));
  if (isFlake > 0.5) {
    rot.x *= 1.0 + (1.0 - vFacet) * 1.1;
  }

  vec2 local = rot + 0.5;
  if (local.x < 0.02 || local.x > 0.98 || local.y < 0.02 || local.y > 0.98) discard;

  float idx = floor(vGlyph + 0.5);
  float col = mod(idx, 4.0);
  float row = floor(idx / 4.0);
  vec2 cellUv = (vec2(col, row) + local) / 4.0;

  float texAlpha = texture2D(uAtlas, cellUv).a;
  float boost = vGlyph >= 9.5 && vGlyph < 14.5 ? (0.68 + 0.85 * vGlint) : (0.86 + 0.30 * vGlint);
  float a = clamp(texAlpha * vAlpha * boost, 0.0, 1.0);
  if (a <= 0.006) discard;

  // Strictly match source span hue in both dark and light modes.
  vec3 rgb;
  if (uDark > 0.5) {
    rgb = min(vec3(1.0), vColor * (1.0 + vGlint * 0.48));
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

/** Build a crisp 512x512 alpha atlas with real characters + Orumi micro-graphics. */
function buildGlyphAtlas(
  chars: string[],
  fontFamily: string,
  fontWeight: string,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_GRID * CELL_PX;
  canvas.height = ATLAS_GRID * CELL_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawInCell = (cellIndex: number, draw: (cx: number, cy: number, s: number) => void) => {
    const col = cellIndex % ATLAS_GRID;
    const row = Math.floor(cellIndex / ATLAS_GRID);
    const cx = col * CELL_PX + CELL_PX / 2;
    const cy = row * CELL_PX + CELL_PX / 2;
    ctx.save();
    draw(cx, cy, CELL_PX * 0.31); // inner safe radius so rotated glyphs never clip
    ctx.restore();
  };

  // Cells 0..7: Real sharp characters sampled from the line being erased!
  for (let i = 0; i < 8; i++) {
    const ch = chars[i % chars.length] ?? "o";
    drawInCell(i, (cx, cy) => {
      ctx.font = `${Math.min(700, Math.max(550, Number(fontWeight) || 600))} 68px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ch, cx, cy + 3);
    });
  }

  // Cell 8: Mini 3-bar chart graphic (Orumi's signature card motif)
  drawInCell(8, (cx, cy, s) => {
    const bw = s * 0.42;
    const gap = s * 0.22;
    const base = cy + s * 0.85;
    const bars = [0.78, 1.22, 1.68];
    const startX = cx - (3 * bw + 2 * gap) / 2;
    bars.forEach((h, idx) => {
      const bh = s * h;
      const x = startX + idx * (bw + gap);
      ctx.beginPath();
      ctx.roundRect(x, base - bh, bw, bh, bw * 0.28);
      ctx.fill();
    });
    // crisp baseline
    ctx.lineWidth = s * 0.14;
    ctx.beginPath();
    ctx.moveTo(cx - s * 1.0, base + s * 0.18);
    ctx.lineTo(cx + s * 1.0, base + s * 0.18);
    ctx.stroke();
  });

  // Cell 9: Mini sparkline / trend chart graphic
  drawInCell(9, (cx, cy, s) => {
    ctx.lineWidth = s * 0.24;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.92, cy + s * 0.56);
    ctx.lineTo(cx - s * 0.28, cy + s * 0.08);
    ctx.lineTo(cx + s * 0.18, cy + s * 0.30);
    ctx.lineTo(cx + s * 0.88, cy - s * 0.62);
    ctx.stroke();
    // small tip dot at end
    ctx.beginPath();
    ctx.arc(cx + s * 0.88, cy - s * 0.62, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
  });

  // Cell 10: Crisp 4-point crystalline star glint
  drawInCell(10, (cx, cy, s) => {
    const inner = s * 0.24;
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 1.08);
    ctx.quadraticCurveTo(cx + inner * 0.35, cy - inner * 0.35, cx + s * 1.08, cy);
    ctx.quadraticCurveTo(cx + inner * 0.35, cy + inner * 0.35, cx, cy + s * 1.08);
    ctx.quadraticCurveTo(cx - inner * 0.35, cy + inner * 0.35, cx - s * 1.08, cy);
    ctx.quadraticCurveTo(cx - inner * 0.35, cy - inner * 0.35, cx, cy - s * 1.08);
    ctx.closePath();
    ctx.fill();
  });

  // Cell 11: Solid sharp diamond crystal flake
  drawInCell(11, (cx, cy, s) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.98);
    ctx.lineTo(cx + s * 0.72, cy);
    ctx.lineTo(cx, cy + s * 0.98);
    ctx.lineTo(cx - s * 0.72, cy);
    ctx.closePath();
    ctx.fill();
  });

  // Cell 12: Hollow prism / outline diamond graphic
  drawInCell(12, (cx, cy, s) => {
    ctx.lineWidth = s * 0.24;
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.88);
    ctx.lineTo(cx + s * 0.68, cy);
    ctx.lineTo(cx, cy + s * 0.88);
    ctx.lineTo(cx - s * 0.68, cy);
    ctx.closePath();
    ctx.stroke();
  });

  // Cell 13: Crisp angular triangle shard
  drawInCell(13, (cx, cy, s) => {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.15, cy - s * 0.92);
    ctx.lineTo(cx + s * 0.86, cy + s * 0.56);
    ctx.lineTo(cx - s * 0.72, cy + s * 0.72);
    ctx.closePath();
    ctx.fill();
  });

  // Cell 14: Delicate plus / cross glint
  drawInCell(14, (cx, cy, s) => {
    ctx.lineWidth = s * 0.22;
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.82);
    ctx.lineTo(cx, cy + s * 0.82);
    ctx.moveTo(cx - s * 0.82, cy);
    ctx.lineTo(cx + s * 0.82, cy);
    ctx.stroke();
  });

  // Cell 15: Soft airy ink dust mote (used sparingly to tie shapes together)
  drawInCell(15, (cx, cy, s) => {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.95);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.42, "rgba(255,255,255,0.65)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.95, 0, Math.PI * 2);
    ctx.fill();
  });

  return canvas;
}

/** Collect real unique characters from a DOM element to feed the atlas. */
function extractUniqueChars(leadEl: HTMLElement, accentEl: HTMLElement): string[] {
  const raw = `${leadEl.textContent ?? ""}${accentEl.textContent ?? ""}`;
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const ch of raw) {
    if (!/[A-Za-z0-9]/.test(ch)) continue;
    if (seen.has(ch)) continue;
    seen.add(ch);
    picked.push(ch);
    if (picked.length >= 8) break;
  }
  return picked.length > 0 ? picked : ["O", "r", "u", "m", "i", "a", "s", "e"];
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
  out: Array<{ x: number; y: number; color: Rgb }>,
) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      if (data[(y * width + x) * 4 + 3] < 48) continue;
      out.push({ x: x / sampleScale, y: y / sampleScale, color });
    }
  }
}

function pickGlyphCell(r: number, i: number): number {
  if (r < 0.30) return i % 8; // crisp micro-characters from the line
  if (r < 0.39) return 8; // mini 3-bar chart
  if (r < 0.46) return 9; // mini sparkline chart
  if (r < 0.60) return 10; // 4-point star glint
  if (r < 0.70) return 11; // diamond crystal flake
  if (r < 0.77) return 12; // hollow prism diamond
  if (r < 0.85) return 13; // angular ink shard
  if (r < 0.90) return 14; // delicate cross glint
  return 15; // subtle fine dust wisp
}

function sampleParticles(opts: DissolveOptions): ParticleArrays {
  const stageRect = opts.stageEl.getBoundingClientRect();
  const w = Math.max(1, stageRect.width);
  const h = Math.max(1, stageRect.height);
  const sampleScale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

  const leadCs = getComputedStyle(opts.leadEl);
  const leadColor = parseCssColor(leadCs.color);
  const accentColor = parseCssColor(getComputedStyle(opts.accentEl).color);
  const atlasChars = extractUniqueChars(opts.leadEl, opts.accentEl);

  const leadCanvas = rasterizeSpan(opts.leadEl, stageRect, sampleScale, w, h);
  const accentCanvas = rasterizeSpan(opts.accentEl, stageRect, sampleScale, w, h);

  const raw: Array<{ x: number; y: number; color: Rgb }> = [];
  const stride = sampleScale >= 1.5 ? 2 : 1;
  collectPixels(leadCanvas, sampleScale, leadColor, stride, raw);
  collectPixels(accentCanvas, sampleScale, accentColor, stride, raw);

  // Keep distinct crisp characters & graphics readable (avoid muddy solid blobs).
  const isNarrow = w < 520;
  const maxParticles = isNarrow ? 540 : 880;
  let chosen = raw;
  if (raw.length > maxParticles) {
    const step = raw.length / maxParticles;
    chosen = [];
    for (let i = 0; i < maxParticles; i++) {
      // Deterministic jittered stride prevents diagonal moire bands.
      const base = Math.floor(i * step);
      const offset = Math.floor(seeded(i, 19) * Math.max(1, step));
      chosen.push(raw[Math.min(raw.length - 1, base + offset)]);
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
  const glyph = new Float32Array(count);
  let maxLifeMs = 1000;

  for (let i = 0; i < count; i++) {
    const pt = chosen[i];
    const r1 = seeded(i, 1);
    const r2 = seeded(i, 2);
    const r3 = seeded(i, 3);
    const r4 = seeded(i, 4);
    const r5 = seeded(i, 5);
    const r6 = seeded(i, 6);
    const r7 = seeded(i, 7);

    origin[i * 2] = pt.x + opts.canvasPadLeft + (r1 - 0.5) * 1.4;
    origin[i * 2 + 1] = pt.y + opts.canvasPadTop + (r2 - 0.5) * 1.4;

    // Strictly preserve source span RGB.
    color[i * 3] = pt.color[0];
    color[i * 3 + 1] = pt.color[1];
    color[i * 3 + 2] = pt.color[2];

    const baseT = 1 - (pt.x - minX) / spanX;
    const wave = Math.sin(pt.y * 0.085) * 0.014;
    const jitter = (r3 - 0.5) * 0.024;
    trigger[i] = Math.min(1, Math.max(0, baseT + wave + jitter));

    const g = pickGlyphCell(r7, i);
    glyph[i] = g;

    // 20% slower, silky lifetime proportional to the slower sweep.
    const isStar = g === 10 || g === 11 || g === 12;
    const lifeSec = isStar ? 0.82 + r4 * 0.30 : 0.72 + r4 * 0.36;
    if (lifeSec * 1000 > maxLifeMs) maxLifeMs = lifeSec * 1000;

    // Controlled propagation: tight graceful plume trailing slightly rightward & upward.
    const driftX = (18 + r5 * 30) * driftScale;
    const driftY = (-28 + r6 * 40) * driftScale;

    let sizePx: number;
    if (g < 8) {
      sizePx = 9.0 + r1 * 5.0; // recognizable micro-characters
    } else if (g === 8 || g === 9) {
      sizePx = 10.5 + r2 * 4.5; // mini bar-chart & sparkline graphics
    } else if (g === 10 || g === 11 || g === 12) {
      sizePx = 7.5 + r3 * 4.5; // crystalline stars & diamonds
    } else if (g === 13 || g === 14) {
      sizePx = 5.6 + r1 * 3.4; // sharp ink shards & cross sparks
    } else {
      sizePx = 3.0 + r2 * 2.2; // delicate dust wisp
    }
    if (isNarrow) sizePx *= 0.88;

    params[i * 4] = lifeSec;
    params[i * 4 + 1] = driftX;
    params[i * 4 + 2] = driftY;
    params[i * 4 + 3] = sizePx;

    meta[i * 4] = r4; // phase
    meta[i * 4 + 1] = (r5 > 0.5 ? 1 : -1) * (1.8 + r6 * 3.8); // slower graceful spin
    meta[i * 4 + 2] = 0.72 + r1 * 0.72; // curl freq
    meta[i * 4 + 3] = r5 > 0.5 ? 1 : -1; // rotation sign
  }

  return {
    count,
    origin,
    color,
    trigger,
    params,
    meta,
    glyph,
    atlasChars,
    fontFamily: leadCs.fontFamily,
    fontWeight: leadCs.fontWeight,
    minX,
    maxX,
    maxLifeMs,
  };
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

  const atlasCanvas = buildGlyphAtlas(data.atlasChars, data.fontFamily, data.fontWeight);
  const atlasTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, atlasTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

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
  bindAttr("aGlyph", data.glyph, 1);

  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uElapsed = gl.getUniformLocation(program, "uElapsed");
  const uSweepMs = gl.getUniformLocation(program, "uSweepMs");
  const uDpr = gl.getUniformLocation(program, "uDpr");
  const uDark = gl.getUniformLocation(program, "uDark");
  const uAtlas = gl.getUniformLocation(program, "uAtlas");

  gl.uniform2f(uResolution, widthCss, heightCss);
  gl.uniform1f(uSweepMs, opts.sweepMs);
  gl.uniform1f(uDpr, dpr);
  gl.uniform1f(uDark, opts.isDark ? 1.0 : 0.0);
  gl.uniform1i(uAtlas, 0);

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
      if (atlasTex) gl.deleteTexture(atlasTex);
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
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < data.count; i++) {
        const lifeMs = data.params[i * 4] * 1000;
        const age = elapsedMs - data.trigger[i] * opts.sweepMs;
        if (age <= 0 || age >= lifeMs) continue;
        const p = age / lifeMs;
        const ease = 1 - Math.pow(1 - p, 2.25);
        const phase = data.meta[i * 4];
        const spin = data.meta[i * 4 + 1];
        const curlFreq = data.meta[i * 4 + 2];
        const swirlRamp = Math.min(1, p / 0.28) * (1 - 0.16 * p);
        const ox = data.origin[i * 2];
        const oy = data.origin[i * 2 + 1];
        const wx = Math.sin(p * 4.2 * curlFreq + phase * 6.283 + oy * 0.045) * 9.5;
        const wy = Math.cos(p * 3.7 * curlFreq + phase * 5.13 + ox * 0.032) * 10.5;
        const x = ox + data.params[i * 4 + 1] * ease + wx * swirlRamp;
        const y = oy + data.params[i * 4 + 2] * ease + wy * swirlRamp;
        const alpha = Math.min(1, p / 0.06) * Math.pow(1 - p, 1.45);
        const g = data.glyph[i];
        const sz = data.params[i * 4 + 3] * (1 - 0.22 * p);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((phase - 0.5) * 0.9 + (age * 0.001) * spin * 0.3);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = cssColors[i];
        if (g < 8) {
          ctx.font = `600 ${Math.max(6, Math.round(sz * 0.72))}px ${data.fontFamily}`;
          ctx.fillText(data.atlasChars[g % data.atlasChars.length] ?? "o", 0, 0);
        } else if (g === 8) {
          const bw = sz * 0.18;
          ctx.fillRect(-sz * 0.28, sz * 0.02, bw, sz * 0.28);
          ctx.fillRect(-bw / 2, -sz * 0.12, bw, sz * 0.42);
          ctx.fillRect(sz * 0.1, -sz * 0.26, bw, sz * 0.56);
        } else {
          const s = sz * 0.46;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.24, -s * 0.24);
          ctx.lineTo(s, 0);
          ctx.lineTo(s * 0.24, s * 0.24);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.24, s * 0.24);
          ctx.lineTo(-s, 0);
          ctx.lineTo(-s * 0.24, -s * 0.24);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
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
 * Create a right-to-left glittery particle dissolve using miniature real
 * characters and Orumi micro-graphics (bar chart, sparkline, stars, prisms,
 * shards), synchronized with the real rendered spans of `leadEl` and `accentEl`.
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
