// Calibration helpers: compare the app's grades with blind expectations and fit the band
// cut-offs and baselines from data. Pure, so the analysis script and the tests share it.

export const BANDS = ["Weak", "Mixed", "Promising", "Strong"] as const;
export type BandName = (typeof BANDS)[number];
export type Floors = { Strong: number; Promising: number; Mixed: number };

export const bandIndex = (b: string) => BANDS.indexOf(b as BandName);

export function bandAt(grade: number, f: Floors): BandName {
  return grade >= f.Strong ? "Strong" : grade >= f.Promising ? "Promising" : grade >= f.Mixed ? "Mixed" : "Weak";
}

function ranks(xs: number[]): number[] {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

export function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** Rank correlation: does the app order books the way the raters do? */
export const spearman = (xs: number[], ys: number[]) => pearson(ranks(xs), ranks(ys));

export type Pair = { grade: number; expected: BandName };

/** Mean distance in bands between the app's band and the expected band (0 = all agree). */
export function bandError(pairs: Pair[], f: Floors): number {
  if (!pairs.length) return 0;
  return pairs.reduce((s, p) => s + Math.abs(bandIndex(bandAt(p.grade, f)) - bandIndex(p.expected)), 0) / pairs.length;
}

export function exactAgreement(pairs: Pair[], f: Floors): number {
  if (!pairs.length) return 0;
  return pairs.filter((p) => bandAt(p.grade, f) === p.expected).length / pairs.length;
}

/**
 * Cut-offs that best reproduce the expected bands. Searches whole grades with bands at least `minWidth`
 * wide; ties go to the floors closest to `prior`, so thin data cannot drag a floor far for nothing.
 */
export function fitFloors(pairs: Pair[], prior: Floors, minWidth = 8): { floors: Floors; error: number } {
  let best = { floors: prior, error: bandError(pairs, prior), dist: 0 };
  for (let s = 55; s <= 95; s++)
    for (let p = 40; p <= s - minWidth; p++)
      for (let m = 20; m <= p - minWidth; m++) {
        const f = { Strong: s, Promising: p, Mixed: m };
        const error = bandError(pairs, f);
        const dist = Math.abs(s - prior.Strong) + Math.abs(p - prior.Promising) + Math.abs(m - prior.Mixed);
        if (error < best.error - 1e-9 || (Math.abs(error - best.error) < 1e-9 && dist < best.dist)) best = { floors: f, error, dist };
      }
  return { floors: best.floors, error: best.error };
}

/** Median of the known scores per feature across works, rounded to the nearest half point. */
export function medianScores(works: { id: string; score: number | null }[][]): Record<string, { median: number; n: number }> {
  const by = new Map<string, number[]>();
  for (const w of works) for (const f of w) if (f.score !== null && f.score !== undefined) by.set(f.id, [...(by.get(f.id) ?? []), f.score]);
  const out: Record<string, { median: number; n: number }> = {};
  for (const [id, xs] of by) {
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    out[id] = { median: Math.round(m * 2) / 2, n: s.length };
  }
  return out;
}
