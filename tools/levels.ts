// Makes the puzzles for Puzzle Mode. Each starts from a real solution, where every piece does something, so all of them can be solved.
// How hard one is comes from thousands of attempts at random: the fewer that work, the harder. See tools/levels.mjs for how to run it.
import { writeFileSync } from 'node:fs';
import { E, N, NODES, Piece, RULES, Rule, S, STEP, W, opens } from '../src/defs';
import type { GNode } from '../src/game';
import { Num, cmp, isBig } from '../src/num';
import { LETTERS, Level, PuzzleGame, wishOf } from '../src/puzzle';

type Rng = () => number;
const random = (seed: number): Rng => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(r: Rng, a: T[]) => a[Math.floor(r() * a.length)];
const shuffle = <T>(r: Rng, a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

interface Put { l: string; x: number; y: number; rot: number; outs: number[] }
interface Floor { w: number; h: number; land: Uint8Array; bx: number; by: number }
const isSource = (l: string) => l === 'g' || l === '7';

/** Works backwards from the box: every way in that needs a number gets a piece that gives it one. One try, null if it gets stuck. `take` gives the next kind of piece. */
function grow(r: Rng, f: Floor, take: (open: number, placed: number) => string | null): Put[] | null {
  const at = new Map<number, Put>(), all: Put[] = [], open: [number, number, number][] = [];
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < f.w && y < f.h && f.land[y * f.w + x] === 1 && !(x === f.bx && y === f.by) && !at.has(y * f.w + x);
  const put = (p: Put) => { at.set(p.y * f.w + p.x, p); all.push(p); return p; };
  const sides = shuffle(r, [E, S, W, N].filter(s => free(f.bx + STEP[s][0], f.by + STEP[s][1])));
  for (const s of sides.slice(0, 1 + Math.floor(r() * sides.length))) open.push([f.bx, f.by, s]);
  while (open.length) {
    const [px, py, side] = open.splice(Math.floor(r() * open.length), 1)[0], x = px + STEP[side][0], y = py + STEP[side][1], out = (side + W) % 4, there = at.get(y * f.w + x);
    if (there) { if (there.outs.includes(out)) continue; return null; }
    if (!free(x, y)) return null;
    const l = take(open.length, all.length);
    if (!l) return null;
    if (l === 'p') { const from = (out + 1 + Math.floor(r() * 3)) % 4; put({ l, x, y, rot: 0, outs: [out] }); open.push([x, y, from]); continue; }
    const d = NODES[LETTERS[l]], rot = (out - pick(r, d.outs) + 4) % 4;
    put({ l, x, y, rot, outs: d.outs.map(s => (s + rot) % 4) });
    if (l !== 'E') { for (const s of d.ins) open.push([x, y, (s + rot) % 4]); continue; }
    // Entanglers come in twos. The other goes anywhere, and at least one of them needs a number.
    const spots: [number, number][] = [];
    for (let i = 0; i < f.w * f.h; i++) if (free(i % f.w, Math.floor(i / f.w))) spots.push([i % f.w, Math.floor(i / f.w)]);
    if (!spots.length) return null;
    const [ex, ey] = pick(r, spots), er = Math.floor(r() * 4);
    put({ l: 'E', x: ex, y: ey, rot: er, outs: [er] });
    open.push([ex, ey, (W + er) % 4]);
    if (r() < 0.3) open.push([x, y, (W + rot) % 4]);
  }
  return all;
}

const maps = (f: Floor) => Array.from({ length: f.h }, (_, y) => Array.from({ length: f.w }, (_, x) => (x === f.bx && y === f.by ? 'X' : f.land[y * f.w + x] ? '.' : ' ')).join(''));
/** Lays pieces on a real floor and works out what they make. */
function run(g: PuzzleGame, puts: Put[]) {
  for (const n of [...g.nodes.keys()]) if (n !== g.box.id) g.nodes.delete(n);
  for (const p of puts) g.spawn(LETTERS[p.l], p.x, p.y, 0n, p.rot);
  g.solve();
  return g;
}

/** Does every piece change something? No passengers, and no 1 × 1. */
function earns(g: PuzzleGame): boolean {
  if (!g.running) return false;
  const one = (v: Num | null) => v === null || cmp(v, 1n) <= 0;
  return g.pieces.every((n: GNode) => {
    if (!n.useful || n.jam || n.made === null) return false;
    const [a, b] = n.got, used = n.feeds.filter(f => f !== null && g.nodes.get(f)!.useful).length;
    switch (n.type) {
      case 'round': case 'mirror': return cmp(n.made, a!) !== 0 && cmp(n.made, 0n) !== 0;
      case 'splitter': case 'copier': return used >= 2;
      case 'seven': return used >= 2;
      case 'expander': return !one(a);
      case 'multiplier': case 'expo': return !one(a) && !one(b);
      case 'prime': case 'square': return !!n.trick && !one(a);
      default: return true;
    }
  });
}

interface Slot { n: number; pool: string; must: string; size: [number, number]; extra: number; max: number; w: number; h: number; carve: number; rule?: string; middle?: boolean; islands?: boolean; aim: number; goal?: string }
/** The course: what each stretch of puzzles teaches, and how big they get. */
const CHAPTERS: { from: number; to: number; pool: string; must: string; size: [number, number]; max: number; wide: [number, number]; islands?: boolean }[] = [
  { from: 1, to: 7, pool: 'gi', must: 'i', size: [2, 7], max: 9, wide: [3, 3] },
  { from: 8, to: 15, pool: 'gir', must: 'r', size: [3, 7], max: 40, wide: [3, 4] },
  { from: 16, to: 21, pool: 'girp', must: 'p', size: [4, 7], max: 40, wide: [4, 4] },
  { from: 22, to: 30, pool: 'girs', must: 's', size: [3, 8], max: 120, wide: [3, 4] },
  { from: 31, to: 37, pool: 'girsa', must: 'a', size: [5, 8], max: 150, wide: [4, 4] },
  { from: 38, to: 45, pool: 'girsam', must: 'm', size: [5, 9], max: 600, wide: [4, 5] },
  { from: 46, to: 53, pool: 'girspame', must: 'e', size: [4, 9], max: 5000, wide: [4, 5] },
  { from: 54, to: 59, pool: 'girsaMe', must: 'M', size: [5, 9], max: 5000, wide: [4, 5] },
  { from: 60, to: 66, pool: 'girspal', must: 'l', size: [7, 10], max: 999, wide: [4, 4] },
  { from: 67, to: 73, pool: 'girsMmc', must: 'c', size: [5, 10], max: 99999, wide: [4, 5] },
  { from: 74, to: 78, pool: 'irsampc7', must: '7', size: [5, 10], max: 99999, wide: [5, 5] },
  { from: 79, to: 83, pool: 'girsamepy', must: 'y', size: [6, 10], max: 99999, wide: [5, 5] },
  { from: 84, to: 87, pool: 'girsamP', must: 'P', size: [6, 10], max: 99999, wide: [5, 5] },
  { from: 88, to: 91, pool: 'girsampq', must: 'q', size: [6, 10], max: 999999, wide: [5, 5] },
  { from: 92, to: 95, pool: 'girsamE', must: 'E', size: [6, 10], max: 99999, wide: [6, 5], islands: true },
  { from: 96, to: 99, pool: 'girsaMlx', must: 'x', size: [6, 10], max: 1e12, wide: [5, 5] },
  { from: 100, to: 100, pool: 'girsaMpx', must: 'x', size: [7, 9], max: Infinity, wide: [6, 5] },
];
const RULED: Record<number, string> = { 13: 'prime+', 26: 'prime+', 28: 'square+', 30: 'triangle', 34: 'square', 41: 'triangle', 44: 'prime+', 50: 'square+', 52: 'least', 57: 'palindrome', 59: 'prime+', 63: 'prime+', 70: 'palindrome+', 73: 'triangle+', 77: 'least', 82: 'square+', 86: 'least', 90: 'palindrome+', 94: 'prime+', 98: 'palindrome+' };
export function slot(n: number): Slot {
  const c = CHAPTERS.find(c => n >= c.from && n <= c.to)!, t = c.to === c.from ? 1 : (n - c.from) / (c.to - c.from), k = Math.round(c.size[0] + t * (c.size[1] - c.size[0]));
  const extra = n < 41 ? 0 : n === 100 ? 3 : Math.max(0, Math.round((n - 40) / 20 + t * 1.5 - 0.7));
  return { n, pool: c.pool, must: c.must, size: n === 100 ? c.size : [k, k + (n > 40 ? 1 : 0)], extra, max: c.max, w: Math.round(c.wide[0] + t * (n > 7 ? 1 : 0)), h: c.wide[1] - (n > 40 && n % 3 === 0 ? 1 : 0), carve: n < 5 ? 0 : 0.15 + 0.75 * Math.min(1, n / 60) * ((n * 7) % 5) / 5, rule: RULED[n], middle: n < 6, islands: c.islands, aim: 0.6 + 8 * (n / 100) ** 0.8 + t * 2.2 };
}

const NICE = new Set([10, 12, 15, 16, 20, 21, 24, 25, 30, 32, 36, 40, 42, 45, 48, 49, 50, 54, 55, 60, 64, 66, 72, 75, 77, 80, 81, 90, 96, 99, 100, 111, 120, 121, 123, 125, 128, 144, 150, 180, 200, 210, 225, 250, 256, 300, 321, 333, 360, 400, 444, 500, 512, 555, 600, 625, 700, 729, 777, 900, 999, 1000, 1024, 1111, 1234, 2000, 2500, 3000, 4096, 4321, 5000, 7777, 10000]);
interface Made { level: Level; solution: string; score: number; hits: number; tries: number; least: number; used: number; at: number }

function floorFor(r: Rng, s: Slot): Floor {
  const flip = r() < 0.5, w = flip ? s.h : s.w, h = flip ? s.w : s.h, land = new Uint8Array(w * h).fill(1);
  if (s.islands) { const gap = 2 + Math.floor(r() * (Math.max(w, h) - 4)); for (let i = 0; i < w * h; i++) if ((w >= h ? i % w : Math.floor(i / w)) === gap) land[i] = 0; }
  const f = { w, h, land, bx: s.middle ? 1 : Math.floor(r() * w), by: s.middle ? 1 : Math.floor(r() * h) };
  return land[f.by * w + f.bx] ? f : floorFor(r, s);
}
/** Takes away some of the squares the solution doesn't need, without breaking the floor into pieces. */
function carve(r: Rng, f: Floor, used: Set<number>, share: number, islands: boolean) {
  const parts = () => { const seen = new Set<number>(); let k = 0; for (let i = 0; i < f.w * f.h; i++) if (f.land[i] && !seen.has(i)) { k++; const next = [i]; seen.add(i); for (let j = next.pop(); j !== undefined; j = next.pop()) for (const [dx, dy] of STEP) { const x = (j % f.w) + dx, y = Math.floor(j / f.w) + dy, q = y * f.w + x; if (x >= 0 && y >= 0 && x < f.w && y < f.h && f.land[q] && !seen.has(q)) { seen.add(q); next.push(q); } } } return k; };
  const want = parts(), spare = shuffle(r, [...f.land.keys()].filter(i => f.land[i] && !used.has(i)));
  for (const i of spare.slice(0, Math.round(spare.length * share))) { f.land[i] = 0; if (parts() !== want) f.land[i] = 1; }
  // No empty rows or columns round the edge
  const xs = [...f.land.keys()].filter(i => f.land[i]).map(i => i % f.w), ys = [...f.land.keys()].filter(i => f.land[i]).map(i => Math.floor(i / f.w)), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
  const land = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) land[i] = f.land[(Math.floor(i / w) + y0) * f.w + (i % w) + x0];
  return { f: { w, h, land, bx: f.bx - x0, by: f.by - y0 }, dx: x0, dy: y0 };
}

/** Tries at random with the pieces you get, and counts how many work. */
function judge(r: Rng, level: Level, f: Floor, enough: number) {
  const g = new PuzzleGame(level), wish = wishOf(level.goal), stock = [...level.has];
  let done = 0, hits = 0, least = 99;
  for (let i = 0; i < enough * 60 && done < enough; i++) {
    const left = shuffle(r, [...stock]), makers = 0.35 + 0.6 * r();
    const puts = grow(r, f, open => {
      const src = left.filter(isSource).length;
      if (src + left.filter(l => l === 'l' || l === 'y' || l === '7').length * 2 < open + 1) return null;
      const some = r() < makers, j = left.findIndex(l => isSource(l) !== some), k = j < 0 ? 0 : j;
      if (!left.length) return null;
      const l = left.splice(k, 1)[0];
      if (l === 'E') { const o = left.indexOf('E'); if (o < 0) return null; left.splice(o, 1); }
      return l;
    });
    if (!puts) continue;
    done++;
    run(g, puts);
    if (g.running && opens(wish, g.box.made!)) { hits++; least = Math.min(least, puts.length); }
  }
  return { done, hits, least };
}

function make(s: Slot, seed: number, wanted: number, enough: number, seconds: number): Made[] {
  const r = random(seed * 7919 + s.n * 104729), found: Made[] = [], pool = [...s.pool].filter(l => !isSource(l)), sources = [...s.pool].filter(isSource);
  for (const end = Date.now() + seconds * 1000; Date.now() < end && found.length < wanted;) {
    const f = floorFor(r, s), last = s.n === 100 ? shuffle(r, [...pick(r, ['ggrrssex', 'grslexp', 'grslexpp'])]) : null, size = s.size[0] + Math.floor(r() * (s.size[1] - s.size[0] + 1)), missing = new Set(s.must);
    const puts = grow(r, f, (open, placed) => {
      if (last) return last.pop() ?? null;
      const room = size - placed - open;
      if (room <= 1) return room < 1 ? null : pick(r, sources);
      if (missing.size && r() < 0.4) { const l = pick(r, [...missing]); missing.delete(l); return l; }
      if (r() < 0.22) return pick(r, sources);
      const l = pick(r, pool);
      return l === 'E' && room < 3 ? null : l;
    });
    if (!puts || last?.length || (!last && (puts.length < s.size[0] || puts.length > size + 1))) continue;
    const kinds = puts.map(p => p.l);
    if ((!last && [...s.must].some(l => !kinds.includes(l))) || (s.n > 14 && new Set(kinds).size < Math.min(3, s.pool.length))) continue;
    if (kinds.filter(l => l === 'E').length > 2 || kinds.filter(l => l === 'x').length > 1 || kinds.filter(l => l === '7').length > 2 || kinds.filter(l => l === 'p').length > 3) continue;
    const g = run(new PuzzleGame({ goal: '1', map: maps(f), has: 'g' }), puts), v = g.box.made!;
    if (!earns(g) || cmp(v, BigInt(s.n < 8 ? 1 : s.n < 31 ? 6 : s.n < 46 ? 10 : s.n < 79 ? 20 : s.n < 96 ? 40 : 1000)) < 0) continue;
    if (s.max === Infinity ? isBig(v) || (v as bigint) !== 10n ** 100n : isBig(v) || (v as bigint) > BigInt(s.max)) continue;
    let goal = `${v}`, nice = 0;
    if (s.rule) {
      const kind = s.rule.replace('+', '') as Rule | 'least', big = v as bigint;
      if (kind !== 'least' && !RULES[kind].ok(v)) continue;
      const digits = 10n ** BigInt(`${big}`.length - 1), floor = big < 20n ? 10n : (big / (digits / (big / digits < 5n ? 2n : 1n) || 1n)) * (digits / (big / digits < 5n ? 2n : 1n) || 1n);
      if (kind === 'least') { if (big < 30n) continue; goal = `${floor}+`; } else if (s.rule.endsWith('+')) { if (big < (s.n < 45 ? 10n : 25n)) continue; goal = `${kind} ${floor}+`; } else goal = kind;
    } else if (s.n > 7 && s.max !== Infinity) nice = (v as bigint) < 10n ** 9n && (NICE.has(Number(v)) || Number(v) % 1000 === 0) ? 0 : Number(v) < 100 ? 0.5 : 1.3;
    const c = carve(r, f, new Set([f.by * f.w + f.bx, ...puts.map(p => p.y * f.w + p.x)]), s.carve, !!s.islands), moved = puts.map(p => ({ ...p, x: p.x - c.dx, y: p.y - c.dy }));
    const more = Array.from({ length: s.extra }, () => pick(r, pool.filter(l => l !== 'E' && l !== 'x')));
    const has = [...kinds, ...more].sort((a, b) => 'girpsalmexPcMy7qE'.indexOf(a) - 'girpsalmexPcMy7qE'.indexOf(b)).join('');
    const level: Level = { goal, map: maps(c.f), has };
    const { done, hits, least } = judge(r, level, c.f, enough);
    // Most of the pieces have to be needed, or there is no puzzle
    if (hits && least < puts.length - (s.rule ? 2 : s.n > 30 ? 1 : 0)) continue;
    const score = Math.log2((done + 2) / (hits + 1));
    found.push({ level, solution: moved.map(p => `${p.l}${p.x},${p.y},${p.rot}`).join(' '), score, hits, tries: done, least, used: puts.length, at: Math.abs(score - s.aim) + nice });
  }
  return found.sort((a, b) => a.at - b.at);
}

const [out, part, parts, seed, seconds] = process.argv.slice(2), result: Record<number, Made[]> = {};
for (let n = 4; n <= 100; n++) if (n % Number(parts) === Number(part)) { result[n] = make(slot(n), Number(seed), 60, n < 40 ? 800 : 3000, Number(seconds)); if (result[n].length < 5) console.log(`${n}: only ${result[n].length} found`); result[n].splice(12); }
writeFileSync(out, JSON.stringify(result));
export type { Piece };
