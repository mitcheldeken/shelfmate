/** Dominant, reasonably saturated colour of a loaded cover image. */
export function dominantColor(img: HTMLImageElement): string | null {
  try {
    const w = 24, h = 36;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    // Score by chroma (not HSL saturation, which inflates for near-black pixels), weighted by chroma²,
    // so a red or teal cover yields its hue instead of a grey average of dark areas.
    const buckets = new Map<string, { n: number; r: number; g: number; b: number; c: number }>();
    let fallback = { n: 0, r: 0, g: 0, b: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const l = (max + min) / 2 / 255;
      const chroma = (max - min) / 255;
      fallback = { n: fallback.n + 1, r: fallback.r + r, g: fallback.g + g, b: fallback.b + b };
      if (l > 0.93 || l < 0.13 || chroma < 0.12) continue;
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const bk = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0, c: 0 };
      bk.n++; bk.r += r; bk.g += g; bk.b += b; bk.c += chroma;
      buckets.set(key, bk);
    }
    let best: { n: number; r: number; g: number; b: number } | null = null;
    let bestScore = -1;
    for (const bk of buckets.values()) {
      const c = bk.c / bk.n;
      const score = bk.n * c * c;
      if (score > bestScore) { bestScore = score; best = bk; }
    }
    // Too few coloured pixels: use the overall average (a genuinely grey cover stays grey).
    if (!best || best.n < data.length / 4 / 60) best = fallback.n ? fallback : null;
    if (!best) return null;
    return liftDark(best.r / best.n, best.g / best.n, best.b / best.n);
  } catch {
    return null; // tainted canvas (no CORS)
  }
}

/**
 * Dark covers would mix into a muddy grey stage. Keep the hue and saturation but lift lightness
 * to a floor so a deep teal cover still reads as teal on its stage.
 */
function liftDark(r: number, g: number, b: number): string {
  const [h, sat, l] = rgbToHsl(r, g, b);
  const floor = sat > 0.12 ? 0.42 : 0.36;
  const [R, G, B] = hslToRgb(h, sat, Math.max(l, floor));
  const hex = (x: number) => Math.round(x).toString(16).padStart(2, "0");
  return `#${hex(R)}${hex(G)}${hex(B)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
