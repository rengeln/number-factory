// The game changes its colours and music each time a big milestone is reached.
import { TRACK, Win } from './defs';
import { Num, gt, gte, pow10, tower } from './num';

export interface Colors {
  /** Behind everything, the factory floor, and its squares. */
  ground: string; floor: string; cell: string;
  /** Land for sale: affordable, not yet, its dashes, and its words. */
  land: string; poor: string; dash: string; words: string;
  /** Panels around the edge. */
  navy: string; card: string; paper: string; line: string;
  /** Things drifting in the background. */
  drift: string;
}
export interface Era { at: Num; rise: number; twinkle: boolean; colors: Colors }

export const GOAL = tower(2, 100); // a googolplex beats the game
const era = (at: Num, rise: number, twinkle: boolean, c: string): Era => {
  const [ground, floor, cell, land, poor, dash, words, navy, card, paper, line, drift] = c.split(' ').map(x => `#${x}`);
  return { at, rise, twinkle, colors: { ground, floor, cell, land, poor, dash, words, navy, card, paper, line, drift } };
};
/** `rise` is how the background drifts, up or down. */
export const ERAS: Era[] = [
  era(0n, 8, false, 'b5d68c fbf4e2 f3ead2 d9ebb0 c4dc9c 86a861 44571f 33405c 46557a fffaf0 d9cfb8 ffffff'), // meadow
  era(pow10(3), 14, false, '7cc7d9 fff8e6 faebc8 f4e2b2 a9dbe3 4c9db2 24505c 1f5a7a 2f7396 f7fdff bcdfe8 ffffff'), // seaside
  era(pow10(6), 20, false, 'f4a9c4 fff5f9 ffe2ed ffdbe7 f9c3d6 d06a94 74264b 7a2e5c 96467a fff7fa f3c6d8 ffffff'), // sweets
  era(pow10(12), -16, false, 'e8834f fff2e0 fcdfbd fbc388 f0a26c b0502a 501f0b 5e2a3a 7d4152 fff6ea f0cfab ffe9b8'), // autumn
  era(pow10(24), 18, false, '1f6f78 dcf4ee c3e6df 8fd0c8 6db5b1 0f4d55 05262b 0e3a46 1c5463 effbf8 b0d8d0 9ff0e4'), // deep sea
  era(pow10(48), 6, true, '2b2f6b d5d9f8 bfc5ef 565ca8 41468c 8d94e0 f4f5ff 191c4a 33387a f3f4ff c3c8ee fff3b0'), // night
  era(pow10(100), 34, false, '4a1030 ffdfd1 ffc7b1 a02d46 7a2040 ff8a5c ffeedd 2c0a20 5a1c3e fff4ee f3c2b0 ff9a4d'), // volcano
  era(tower(1, 1000), 10, true, '0b0d22 cfc9f3 bab1e9 3d377c 252156 8f7bff efecff 120f30 332c6e f6f3ff cbc3f2 b9f3ff'), // space
  era(GOAL, 26, true, '24103f fff2c2 ffe494 7443b0 4c2f7c ffd84d fff6d2 3d1c5e 6a3a96 fffbe8 f3dc92 ffd84d'), // golden cosmos
];
/** `best` is the most made in one pulse. */
export const eraOf = (best: Num): number => ERAS.reduce((top, e, i) => (gte(best, e.at) ? i : top), 0);

/** The next thing to aim for: something to win, or new colours. All are measured by what one pulse makes. */
export function goalAfter(g: { best: Num; won: number; goal: Num }): { next?: Win; from: Num } {
  const win = TRACK[g.won] && { ...TRACK[g.won], at: g.goal }, era = ERAS.find(e => gt(e.at, g.best));
  const next: Win | undefined = win && !(era && gt(win.at, era.at)) ? win : era && { at: era.at };
  const from = [...TRACK.slice(0, g.won), ...ERAS].map(x => x.at).filter(at => !next || gt(next.at, at)).reduce((a, b) => (gt(b, a) ? b : a), 1n as Num);
  return { next, from };
}

const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const blend = (a: string, b: string, t: number) => {
  const x = channels(a), y = channels(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** How easily one colour reads on another: 4.5 or more is comfortable. */
export const contrast = (a: string, b: string) => {
  const light = (h: string) => { const [r, g, bl] = channels(h).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [hi, lo] = [light(a), light(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

/** The colours on screen right now, fading from one era to the next. */
export class Painter {
  now: Colors;
  private from: Colors; private to: Colors; private t = 1;
  constructor(era: number) { this.now = this.from = this.to = ERAS[era].colors; }
  go(era: number) { this.from = this.now; this.to = ERAS[era].colors; this.t = 0; }
  /** Returns true while the colours are still changing. */
  step(dt: number): boolean {
    if (this.t >= 1) return false;
    this.t = Math.min(1, this.t + dt / 1.5);
    const k = this.t * this.t * (3 - 2 * this.t);
    this.now = Object.fromEntries(Object.entries(this.from).map(([key, v]) => [key, blend(v, this.to[key as keyof Colors], k)])) as unknown as Colors;
    return true;
  }
}
