// Puzzle Mode's rules: a fixed floor, a handful of pieces, and one box that wants the right number. No stars, prices or power.
import { CHUNK, NodeType, Piece, RULES, Rule, Wish, opens } from './defs';
import { GNode, Game } from './game';
import { LEVELS } from './levels';
import { Num, cmp, num } from './num';

/**
 * One puzzle. `goal` is an exact number ("24"), at least a number ("100+"), a kind of number ("prime"), or both ("prime 50+").
 * On the map, "." is a square to build on, "X" the box and a space nothing at all. `has` is one letter for every piece you get.
 */
export interface Level { goal: string; map: string[]; has: string }
export const LETTERS: Record<string, Piece> = {
  g: 'generator', i: 'inc', r: 'round', p: 'pass', s: 'stacker', a: 'adder', l: 'splitter', m: 'multiplier', e: 'expander', x: 'expo',
  P: 'prime', c: 'concat', M: 'mirror', y: 'copier', 7: 'seven', q: 'square', E: 'entangler',
};
const letterOf = Object.fromEntries(Object.entries(LETTERS).map(([l, t]) => [t, l])) as Record<Piece, string>;

/** The first puzzle each piece turns up in, counting from 1. */
export const firstOf = (t: Piece) => LEVELS.findIndex(l => [...l.has].some(c => LETTERS[c] === t)) + 1;

export function wishOf(goal: string): Wish {
  const [, rule, digits, more] = /^([a-z]*) ?(?:(\d+)(\+?))?$/.exec(goal)!, n = digits === undefined ? undefined : num(BigInt(digits));
  return { ...(rule ? { rule: rule as Rule } : {}), ...(n === undefined ? {} : more ? { least: n } : { want: n }) };
}
/** What the box wants, in words. */
export const wishText = (w: Wish, say: (n: Num) => string) =>
  w.rule ? `${RULES[w.rule].about}${w.least === undefined ? '' : `, and ${say(w.least)} or more`}` : w.least !== undefined ? `${say(w.least)} or more` : `exactly ${say(w.want!)}`;

export class PuzzleGame extends Game {
  wholeLand = false;
  heart: NodeType = 'box';
  noLand = 'Pieces only go on the squares';
  protected keepsHoles = false;
  /** Pieces that come with this puzzle, by kind. */
  readonly has = new Map<NodeType, number>();
  readonly box: GNode;
  /** The box has its number, and that has been cheered already. */
  done = false;
  private land = new Set<string>();

  constructor(public level: Level) {
    super(0);
    this.nodes.clear(); this.chunks.clear();
    let bx = 0, by = 0;
    level.map.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === ' ') return;
      this.land.add(`${x},${y}`); this.chunks.add(`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`);
      if (c === 'X') { bx = x; by = y; }
    }));
    for (const l of level.has) this.has.set(LETTERS[l], (this.has.get(LETTERS[l]) ?? 0) + 1);
    this.box = Object.assign(this.spawn('box', bx, by), wishOf(level.goal));
    this.solve();
  }

  // Everything is free, but there is only so much of it
  hasLand(cx: number, cy: number) { return this.land.has(`${cx},${cy}`); }
  isUnlocked(type: NodeType) { return this.has.has(type); }
  spare(type: NodeType) { return (this.has.get(type) ?? 0) - this.count(type); }
  watts() { return 0; }
  frontier(): [number, number][] { return []; }
  get interval() { return 2; }
  bounds(): [number, number, number, number] { const { map } = this.level; return [-0.6, -0.6, Math.max(...map.map(r => r.length)) + 0.6, map.length + 0.6]; }
  build(type: NodeType, cx: number, cy: number, rot = 0): GNode | null {
    if (this.spare(type) < 1 || !this.isFree(cx, cy)) return null;
    const n = this.spawn(type, cx, cy, 0n, type === 'pass' ? 0 : rot);
    this.solve();
    return n;
  }

  get met() { return this.running && opens(this.box, this.box.made!); }
  solve() {
    super.solve();
    if (this.box) this.box.trick = this.done && this.met ? 'solved' : undefined; // not there yet while the first land is laid
  }

  step(dt: number) {
    if (!this.running) { this.beat = 0; return; }
    this.beat += dt;
    if (this.beat < this.interval) return;
    this.beat = 0;
    const n = this.box, made = n.made!;
    this.events.push({ kind: 'beat' });
    for (const p of this.nodes.values()) if (p !== n && p.trick && p.useful && p.made !== null && !this.done) this.events.push({ kind: 'trick', node: p.id, text: p.trick });
    if (this.met) {
      if (this.done) return;
      this.done = true; this.solve();
      this.events.push({ kind: 'open', cx: n.cx, cy: n.cy, prize: { coins: 0 } });
      return;
    }
    this.done = false;
    if (made !== 0n && (n.tried === undefined || cmp(made, n.tried))) this.events.push({ kind: 'wrong', node: n.id, val: made });
    n.tried = made;
  }

  /** Where every piece is: a letter, its square and how it is turned. */
  layout(): string { return this.pieces.map(n => `${letterOf[n.type as Piece]}${n.cx},${n.cy},${n.rot}`).join(' '); }
  /** Puts pieces back. Anything that doesn't fit this puzzle is left out. */
  restore(text: string) {
    for (const bit of text.split(' ')) { const m = /^(.)(\d+),(\d+),([0-3])$/.exec(bit); if (m && LETTERS[m[1]]) this.build(LETTERS[m[1]], +m[2], +m[3], +m[4]); }
  }
}

// ---- Progress, kept on this device ----
const KEY = 'number-factory.puzzles', MODE = 'number-factory.mode';
export interface Progress { solved: Set<number>; /** Counting from 1. */ now: number; layouts: Record<number, string> }
const good = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= LEVELS.length;
export function readProgress(raw: unknown): Progress {
  const s = (raw ?? {}) as { solved?: unknown; now?: unknown; layouts?: unknown };
  return {
    solved: new Set(Array.isArray(s.solved) ? s.solved.filter(good) : []), now: good(s.now) ? (s.now as number) : 1,
    layouts: Object.fromEntries(Object.entries((s.layouts ?? {}) as object).filter(([n, t]) => good(Number(n)) && typeof t === 'string')),
  };
}
export const writeProgress = (p: Progress) => ({ solved: [...p.solved].sort((a, b) => a - b), now: p.now, layouts: p.layouts });
export function loadProgress(): Progress { try { return readProgress(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return readProgress(null); } }
export const storeProgress = (p: Progress) => localStorage.setItem(KEY, JSON.stringify(writeProgress(p)));
export const inPuzzles = () => localStorage.getItem(MODE) === 'puzzle';
export const setMode = (puzzle: boolean) => localStorage.setItem(MODE, puzzle ? 'puzzle' : 'factory');
