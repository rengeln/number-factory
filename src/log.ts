import { SPECIALS, UPGRADES } from './defs';
import type { Game } from './game';
import { Num, gte, pow10 } from './num';

/**
 * A playtest log: how long things took, for tuning. It stays on this device until a grown-up sends it.
 * It never holds the factory's name, the save code or anything that was typed.
 */

/** Where the email button sends logs. This is public, in the game and on GitHub. Empty means the sender fills it in. */
export const PLAYTEST_EMAIL = '';
declare const __BUILD__: string;

const KEY = 'number-factory.log';
/** Sizes of pulse worth timing, in zeros. */
const SIZES = [1, 2, 3, 4, 6, 9, 12, 15, 18, 24, 33, 48, 63, 100, 1000];
const MARKS = SIZES.map(pow10);
/** Land worth timing. */
const LAND = [2, 3, 4, 5, 7, 10, 15, 20, 30, 45, 60];
/** Seconds since the last touch before it counts as only watching. */
const IDLE = 30;
/** Seconds away that make coming back a new visit. */
const VISIT = 600;
const VISITS = 12;
/** Mail apps drop links longer than about 2,000 letters. */
export const LONGEST = 1900;
type Stop = 'power' | 'loop' | 'hole';

/** Times are seconds with the game open. -1 means it was there before the log began. */
export interface LogData {
  v: 1; id: string; seed: number; began: number; seen: number; build: string;
  open: number; active: number; visits: number; lengths: number[]; // of the last few visits
  won: number[]; sizes: Record<string, number>; land: Record<string, number>;
  /** When each piece or upgrade was first used, and how many were built or bought. */
  items: Record<string, [first: number, count: number]>;
  stops: Partial<Record<Stop, [times: number, seconds: number]>>;
  /** The longest waits with nothing new: when they started, and how long. */
  quiet: [number, number][]; fresh: number;
}

export class Log {
  private next = 0;
  private stop: Stop | null = null;
  private touched = Infinity;
  /** `had`: this factory was already being played when the log began. */
  constructor(public d: LogData, had: Game | null) {
    if (!had) return;
    for (let i = 0; i < had.won; i++) d.won.push(-1);
    SIZES.forEach((z, i) => { if (gte(had.best, MARKS[i])) d.sizes[z] = -1; });
    for (const n of LAND) if (had.chunks.size >= n) d.land[n] = -1;
    for (const u of UPGRADES) if (had.up(u.id)) d.items[u.id] = [-1, had.up(u.id)];
    for (const n of had.nodes.values()) if (!had.isFixed(n.id)) this.item(n.type, -1);
  }

  static fresh(g: Game, had: boolean, now = Date.now()): Log {
    const id = Array.from({ length: 6 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
    return new Log({ v: 1, id, seed: g.seed, began: now, seen: now, build: __BUILD__, open: 0, active: 0, visits: 0, lengths: [], won: [], sizes: {}, land: {}, items: {}, stops: {}, quiet: [], fresh: 0 }, had ? g : null);
  }

  private item(id: string, at: number, more = 1) { const it = (this.d.items[id] ??= [at, 0]); it[1] += more; }

  /** Call when the page opens, before `watch`. */
  open(g: Game, now = Date.now()) {
    this.next = g.nextId; this.d.build = __BUILD__;
    if (!this.d.visits || now - this.d.seen > VISIT * 1000) this.visit();
    this.d.seen = now;
  }
  private visit() { this.d.visits++; this.d.lengths.push(0); if (this.d.lengths.length > VISITS) this.d.lengths.shift(); }
  touch() { this.touched = 0; }

  /** Looks for anything new. The game knows nothing about it. */
  watch(g: Game, seconds: number, now = Date.now()) {
    const d = this.d;
    if (now - d.seen > VISIT * 1000) this.visit();
    d.seen = now;
    if (seconds > 10) seconds = 0; // the game was in the background
    d.open += seconds; d.lengths[d.lengths.length - 1] += seconds;
    this.touched += seconds;
    if (this.touched < IDLE) d.active += seconds;
    const at = Math.round(d.open);
    let news = false;
    for (; d.won.length < g.won; news = true) d.won.push(at);
    SIZES.forEach((z, i) => { if (!(z in d.sizes) && gte(g.best, MARKS[i])) { d.sizes[z] = at; news = true; } });
    for (const n of LAND) if (!(n in d.land) && g.chunks.size >= n) { d.land[n] = at; news = true; }
    if (g.nextId > this.next) {
      for (const n of g.nodes.values()) if (n.id >= this.next && !g.isFixed(n.id)) { news ||= !d.items[n.type]; this.item(n.type, at); }
      this.next = g.nextId;
    }
    for (const id in g.ups) { const more = g.ups[id] - (d.items[id]?.[1] ?? 0); if (more > 0) { news ||= !d.items[id]; this.item(id, at, more); } }
    const stop: Stop | null = g.running ? null : g.hole ? 'hole' : g.loop ? 'loop' : 'power';
    if (stop) { const s = (d.stops[stop] ??= [0, 0]); if (stop !== this.stop) s[0]++; s[1] += seconds; }
    this.stop = stop;
    if (news) { d.quiet = this.waits(); d.fresh = d.open; }
  }
  /** The three longest waits, with the one going on now. */
  private waits(): [number, number][] {
    const { quiet, fresh, open } = this.d;
    return [...quiet, [Math.round(fresh), Math.round(open - fresh)] as [number, number]].filter(q => q[1] >= 60).sort((a, b) => b[1] - a[1]).slice(0, 3);
  }

  /** Short enough for an email, and plain enough to see what is in it. tools/logs.mjs reads it. */
  text(g: Game): string {
    const d = this.d, r = Math.round, t = (n: number) => (n < 0 ? 'x' : n), pairs = (o: Record<string, number>) => Object.entries(o).map(([k, n]) => `${k}:${t(n)}`).join();
    return ['[NF1', `id ${d.id}`, `game ${d.build}`, `screen ${screenKind()}`, `days ${r((d.seen - d.began) / 864e5)}`,
      `open ${r(d.open)}`, `active ${r(d.active)}`, `visits ${d.visits}:${d.lengths.map(s => r(s / 60)).join()}`,
      `best ${zeros(g.best)}`, `won ${d.won.map(t).join()}`, `size ${pairs(d.sizes)}`, `land ${g.chunks.size}:${pairs(d.land)}`,
      `stops ${Object.entries(d.stops).map(([k, [n, s]]) => `${k}:${n}:${r(s)}`).join()}`,
      `quiet ${this.waits().map(q => q.join(':')).join()}`,
      `awards ${g.got.size}`, `coins ${g.spent}:${g.coins}`, `boxes ${g.opened}`,
      `spare ${SPECIALS.filter(s => g.spare(s)).map(s => `${s}:${g.spare(s)}`).join()}`,
      `items ${Object.entries(d.items).map(([k, [f, n]]) => `${k}:${t(f)}${n > 1 ? `:${n}` : ''}`).join()}`, 'END]'].join('\n');
  }
}

/** The best pulse, as its number of zeros. */
function zeros(n: Num) { let z = 0; while (z < 999 && gte(n, pow10(z + 1))) z++; return z < 999 ? z : 'huge'; }
const screenKind = () => {
  if (typeof matchMedia === 'undefined') return 'none';
  return `${Math.min(innerWidth, innerHeight) < 500 ? 'phone' : matchMedia('(pointer: coarse)').matches ? 'tablet' : 'computer'}`;
};

/** A link that opens the mail app with the log written in. `whole` is false if the log was too long and has to be pasted. */
export function mailLink(text: string): { url: string; whole: boolean } {
  // These are allowed in a link as they are, which keeps it short
  const safe = (s: string) => encodeURIComponent(s).replace(/%3A/g, ':').replace(/%2C/g, ',');
  const make = (log: string) => `mailto:${PLAYTEST_EMAIL}?subject=${safe('Number Factory playtest')}&body=${safe(`Fun parts:\n\nStuck or boring parts:\n\nPlayer's age:\n\n${log}\n`)}`;
  const url = make(text);
  return url.length <= LONGEST ? { url, whole: true } : { url: make('Paste the log here:'), whole: false };
}

export function loadLog(g: Game, had: boolean): Log {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as LogData | null;
    if (d?.v === 1 && d.seed === g.seed && had && d.items && d.won && d.lengths) return new Log(d, null);
  } catch { /* start again */ }
  return Log.fresh(g, had);
}
export const storeLog = (log: Log) => localStorage.setItem(KEY, JSON.stringify(log.d));
export const wipeLog = () => localStorage.removeItem(KEY);
