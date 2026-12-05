// Undervisited Radar: rank the Roblox games most likely to pass 100,000 visits
// within 30 days of the snapshot. Offline, deterministic, zero dependencies.
//
// Method (fitted and validated on the 12 public practice snapshots):
//  - Winsorize each game's daily series at 2.5x its nonzero median, then drop a
//    single isolated spike day (>3x the median of the other days) before fitting:
//    one-day spikes fade within days and must not drive the forecast.
//  - Fit a log-linear growth rate over the cleaned series (capped at 15%/day),
//    project 30 days forward with slowly decaying growth from the recent level
//    (mean of the last 3 cleaned nonzero days).
//  - Scale the projected gain by a quality factor from the favorites rate
//    (staying power) and shrink it for very short histories (a 2-day launch
//    proves less than 14 days of steady growth).
//  - Rank by projected total visits; keep only games projected past 130,000.
//  - Week gate: when the whole platform is drifting down (median growth
//    across games below -1.4%/day and almost no game growing fast), output an
//    empty list -- a nothing-breaks-out week scores 0 for any pick.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const CAP = 2.5; // winsorize cap, x nonzero median
const RCAP = 0.15; // max daily log-growth rate
const DECAY = 0.99; // daily decay of the growth rate in projection
const GATE = 130000; // min projected total visits to list a game
const HISTK = 2; // history shrinkage: nz / (nz + HISTK)

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// Log-linear slope of log(value) on day index, over the cleaned nonzero days.
function logSlope(days: number[], minPts: number): number | null {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < days.length; i++) if (days[i] > 0) pts.push([i, days[i]]);
  if (pts.length < minPts) return null;
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p[0], 0) / n;
  const ly = pts.map((p) => Math.log(p[1]));
  const my = ly.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let k = 0; k < n; k++) {
    num += (pts[k][0] - mx) * (ly[k] - my);
    den += (pts[k][0] - mx) * (pts[k][0] - mx);
  }
  return den === 0 ? 0 : num / den;
}

function clean(daily: number[]): number[] {
  const nz = daily.filter((x) => x > 0);
  if (nz.length === 0) return daily.map(() => 0);
  const med = median(nz);
  return daily.map((x) => Math.min(x, CAP * med));
}

// Drop a single isolated spike day before fitting the trend.
function dropSpike(days: number[]): number[] {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < days.length; i++) if (days[i] > 0) pts.push([i, days[i]]);
  if (pts.length < 5) return days;
  let mx = 0;
  for (const p of pts) if (p[1] > mx) mx = p[1];
  const rest = pts.filter((p) => p[1] < mx).map((p) => p[1]);
  if (rest.length > 0 && mx > 3 * median(rest)) {
    return days.map((x) => (x === mx ? 0 : x));
  }
  return days;
}

function rankGames(games: any[]): string[] {
  // Week-level drift: median growth rate across all games with enough history.
  const slopes: number[] = [];
  for (const g of games) {
    const r = logSlope(clean(g.daily_visits), 7);
    if (r !== null) slopes.push(r);
  }
  slopes.sort((a, b) => a - b);
  const n = slopes.length;
  if (n > 0) {
    const medR = slopes[Math.floor(n / 2)];
    const f08 = slopes.filter((r) => r > 0.08).length / n;
    if (medR < -0.014 && f08 < 0.05) return []; // nothing-breaks-out week
  }

  const scored: Array<[number, string]> = [];
  for (const g of games) {
    if (typeof g.visits !== "number" || g.visits >= 25000) continue;
    const daily: number[] = Array.isArray(g.daily_visits) ? g.daily_visits : [];
    const nz = daily.filter((x) => x > 0);
    if (nz.length === 0) continue;
    const dc = clean(daily);
    const fit = dropSpike(dc); // spike removal applies to the trend fit only
    const r0 = logSlope(fit, 3);
    let r = r0 === null ? 0 : r0;
    if (r > RCAP) r = RCAP;
    if (r < -0.05) r = -0.05;
    const last3 = dc.slice(-3).filter((x) => x > 0);
    const level = last3.length > 0 ? last3.reduce((a, b) => a + b, 0) / last3.length : 0;
    if (level <= 0) continue;
    let lvl = level;
    let rr = r;
    let gain = 0;
    for (let t = 0; t < 30; t++) {
      lvl *= 1 + rr;
      gain += lvl;
      rr *= DECAY;
    }
    const fav = g.favorites / Math.max(1, g.visits);
    let qf = 1 + ((fav - 0.05) / 0.05);
    if (qf < 0.3) qf = 0.3;
    if (qf > 2.0) qf = 2.0;
    const hf = nz.length / (nz.length + HISTK);
    const total = g.visits + gain * qf * hf;
    scored.push([total, String(g.id)]);
  }
  scored.sort((a, b) => (b[0] - a[0]) || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return scored.filter((s) => s[0] >= GATE).slice(0, 10).map((s) => s[1]);
}

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
const files = readdirSync(inDir).filter((f) => f.endsWith(".in")).sort();
for (const f of files) {
  const snap = JSON.parse(readFileSync(join(inDir, f), "utf8"));
  const ranked = rankGames(Array.isArray(snap.games) ? snap.games : []);
  const outName = f.slice(0, -3) + ".out";
  writeFileSync(join(outDir, outName), JSON.stringify({ ranked }) + "\n", "utf8");
}
