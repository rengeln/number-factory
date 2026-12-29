// The pieces, the upgrade tree, the land, and every tunable number in the game.
import { Num, add, cmp, commas, concat, div, fmt, gt, gte, isBig, isPrime, isSquare, mirror, mul, num, pow, pow10, short, sub, tower } from './num';

export type Basic = 'generator' | 'inc' | 'pass' | 'adder' | 'stacker' | 'round' | 'splitter' | 'multiplier' | 'expander' | 'expo';
export type Special = 'prime' | 'concat' | 'mirror' | 'copier' | 'seven' | 'square' | 'entangler' | 'charger';
/** Anything that can be placed. */
export type Piece = Basic | Special;
/** The Exit, Power Plants and puzzle boxes are part of the land. */
export type NodeType = Basic | Special | 'exit' | 'plant' | 'box';
/** How many times an upgrade has been bought. */
export type Up = (id: string) => number;

/** Sides of a square, clockwise. A piece turned by `rot` has each side moved on by `rot`. */
export const E = 0, S = 1, W = 2, N = 3;
export const STEP: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export const CHUNK = 3;
/** The Exit, Power Plants and puzzle boxes sit in the middle of their land. */
export const MIDDLE = 1;

export interface NodeDef {
  name: string;
  color: string;
  dark: string;
  /** Sides with inputs and outputs before turning. */
  ins: number[];
  outs: number[];
  /** Names for the inputs when their order matters. */
  names?: string[];
  label: string | ((up: Up) => string);
  about: string | ((up: Up) => string);
  /** What it makes from the numbers that arrived, and the name of its trick if it worked. */
  make: (got: Num[], up: Up) => { val: Num; trick?: string };
}

const flat = (val: Num) => ({ val });
const trick = (won: boolean, x: Num, times: Num, name: string) => (won ? { val: mul(x, times), trick: name } : { val: x });

const sum = (v: Num[]) => v.reduce(add, 0n as Num);
/** Pieces with a number on them. That number, or how often it has gone up, is their level, and it never stops going up. */
export const LEVELED = ['generator', 'inc', 'stacker', 'round'] as const;
/** The number on a Generator, Incrementer, Stacker or Round Up, after upgrades. Round Up goes 5, 10, 20, 50, 100, 200, 500 and so on. */
export const value = (t: (typeof LEVELED)[number], up: Up): Num => {
  const l = up(`${t}.val`);
  if (t === 'round') return mul([5n, 10n, 20n][l % 3], pow10(Math.floor(l / 3)));
  if (t === 'generator') return pow(2n, BigInt(l)); // doubles, so a level is worth as much as another Stacker in every line
  return BigInt(t === 'stacker' ? 2 + l : 1 + (l * (l + 1)) / 2); // Incrementers go up by 1, then 2, then 3: adding 1 every time would soon mean nothing
};
/** Up to the next multiple. One that is there already stays put, just like at school. */
const roundUp = (x: Num, to: Num): Num => (gt(to, x) ? to : isBig(x) || isBig(to) ? x : num(((x + to - 1n) / to) * to));

/** ": 7 makes 10, 10 stays 10", while the numbers are small enough to help. */
const roundExample = (to: Num) => (isBig(to) || to > 1000n ? '' : `: ${fmt((to * 3n) / 2n)} makes ${fmt(to * 2n)}, ${fmt(to * 2n)} stays ${fmt(to * 2n)}`);

const most = (a: Num, b: Num) => (gt(b, a) ? b : a);
const primeTimes = (up: Up) => (up('prime.more') ? 100n : 10n), squareTimes = (up: Up) => (up('square.more') ? 100n : 25n), sevens = (up: Up) => (up('seven.more') ? 77n : 7n);

export const NODES: Record<NodeType, NodeDef> = {
  generator: {
    name: 'Generator', color: '#f2a516', dark: '#b87706', ins: [], outs: [E], label: up => short(value('generator', up)),
    about: up => `Makes ${fmt(value('generator', up))}`, make: (_, up) => flat(value('generator', up)),
  },
  inc: { // turns right
    name: 'Incrementer', color: '#e5533d', dark: '#a83222', ins: [W], outs: [S], label: up => `+${value('inc', up)}`,
    about: up => `Adds ${value('inc', up)}${up('inc.way') ? ' to everything that comes in' : ''}`, make: (got, up) => flat(add(sum(got), value('inc', up))),
  },
  adder: { // a T
    name: 'Adder', color: '#d8488f', dark: '#982a61', ins: [W, E], outs: [S], label: up => (up('adder.way') ? 'X+Y+Z' : 'X+Y'),
    about: up => `Adds ${up('adder.way') ? 'two or three' : 'two'} numbers${up('adder.twins') ? '. Twins get 10 times bigger' : ''}`,
    make: (got, up) => trick(up('adder.twins') > 0 && got.every(x => cmp(x, got[0]) === 0), sum(got), 10n, 'twins'),
  },
  stacker: { // turns left
    name: 'Stacker', color: '#2f9e6e', dark: '#1a6847', ins: [W], outs: [N], label: up => `×${value('stacker', up)}`,
    about: up => `Multiplies by ${value('stacker', up)}`, make: ([x], up) => flat(mul(x, value('stacker', up))),
  },
  round: { // straight on
    name: 'Round Up', color: '#12969a', dark: '#0a6064', ins: [W], outs: [E], label: up => `↑${short(value('round', up))}`,
    about: up => `Rounds up to the ${fmt(value('round', up))} times table${roundExample(value('round', up))}`, make: ([x], up) => flat(roundUp(x, value('round', up))),
  },
  pass: { // finds its own way in and out from what is next to it: see solve()
    name: 'Pass-Thru', color: '#7d6c5c', dark: '#4e4238', ins: [W], outs: [E], label: 'PASS',
    about: 'Carries a number straight on or round a corner. Put it between one way out and one way in', make: ([x]) => flat(x),
  },
  splitter: { // a T, the other way round
    name: 'Splitter', color: '#8a9a1c', dark: '#59640e', ins: [W], outs: [N, S], label: 'X|X',
    about: up => `Sends the same number out of two sides${up('splitter.twice') ? ', 2 times bigger' : ''}`, make: ([x], up) => flat(up('splitter.twice') ? mul(x, 2n) : x),
  },
  multiplier: { // in from two touching sides
    name: 'Multiplier', color: '#6a55d9', dark: '#43329c', ins: [W, N], outs: [E], label: up => (up('multiplier.way') ? 'X×Y×Z' : 'X×Y'),
    about: up => `Multiplies ${up('multiplier.way') ? 'two or three' : 'two'} numbers${up('multiplier.ten') ? ', then makes it 10 times bigger' : ''}`, make: (got, up) => flat(got.reduce(mul, (up('multiplier.ten') ? 10n : 1n) as Num)),
  },
  expander: { // turns left
    name: 'Expander', color: '#1f8fc4', dark: '#0f5f86', ins: [W], outs: [N], label: up => (up('expander.cube') ? 'X³' : 'X²'),
    about: up => (up('expander.cube') ? 'Makes X × X × X' : 'Multiplies a number by itself'),
    make: ([x], up) => flat(up('expander.cube') ? mul(x, mul(x, x)) : mul(x, x)),
  },
  expo: {
    name: 'Exponentiator', color: '#1c7c86', dark: '#0e4f56', ins: [W, N], outs: [S], names: ['X', 'Y'], label: 'Xʸ',
    about: up => `Multiplies Y copies of X${up('expo.ten') || up('expo.twice') ? '' : ': 2 and 5 make 2×2×2×2×2'}${up('expo.ten') ? '. X gets 10 times bigger first' : ''}${up('expo.twice') ? '. Y is doubled first' : ''}`, make: ([x, y], up) => flat(pow(up('expo.ten') ? mul(x, 10n) : x, up('expo.twice') ? mul(y, 2n) : y)),
  },

  prime: {
    name: 'Prime Engine', color: '#8a2f6b', dark: '#5a1a45', ins: [W], outs: [E], label: up => `PRIME ×${primeTimes(up)}`,
    about: up => `A prime number gets ${primeTimes(up)} times bigger`, make: ([x], up) => trick(isPrime(x), x, primeTimes(up), 'prime'),
  },
  square: {
    name: 'Square Engine', color: '#4b5fae', dark: '#2d3c78', ins: [W], outs: [S], label: up => `■ ×${squareTimes(up)}`,
    about: up => `A square number, like 9 or 16, gets ${squareTimes(up)} times bigger`, make: ([x], up) => trick(isSquare(x), x, squareTimes(up), 'square'),
  },
  concat: {
    name: 'Concatenator', color: '#a8562a', dark: '#6e3413', ins: [W, E], outs: [S], names: ['X', 'Y'], label: 'XY',
    about: up => (up('concat.best') ? 'Sticks two numbers together in the order that makes more' : 'Sticks two numbers together: 12 and 34 make 1234'),
    make: ([x, y], up) => flat(up('concat.best') ? most(concat(x, y), concat(y, x)) : concat(x, y)),
  },
  mirror: {
    name: 'Mirror', color: '#5d7285', dark: '#3a4a58', ins: [W], outs: [N], label: '12→21',
    about: up => `Turns a number back to front: 12 makes 21${up('mirror.best') ? ', but only if that is bigger' : ''}`, make: ([x], up) => flat(up('mirror.best') ? most(x, mirror(x)) : mirror(x)),
  },
  copier: {
    name: 'Copier', color: '#6f8f1f', dark: '#465c0e', ins: [W], outs: [E, N, S], label: 'COPY',
    about: up => `Sends the same number out of three sides${up('copier.twice') ? ', 2 times bigger' : ''}`, make: ([x], up) => flat(up('copier.twice') ? mul(x, 2n) : x),
  },
  seven: {
    name: 'Lucky Seven', color: '#c98a00', dark: '#855a00', ins: [], outs: [E, S, W, N], label: up => `${sevens(up)}`, about: up => `Makes ${sevens(up)} on every side`, make: (_, up) => flat(sevens(up)),
  },
  entangler: { // straight on. What it makes is worked out from every Entangler at once: see solve()
    name: 'Entangler', color: '#a746c9', dark: '#6b2585', ins: [W], outs: [E], label: up => (up('hole') ? 'LINK ×' : 'LINK +'),
    about: up => `Entanglers ${up('hole') ? 'multiply' : 'add'} all their numbers together, however far apart. Every one makes the answer`,
    make: (got, up) => flat(up('hole') ? got.reduce(mul, 1n as Num) : sum(got)),
  },
  charger: { // straight on. The doubling is in solve()
    name: 'Supercharger', color: '#2f5fe0', dark: '#1a3a99', ins: [W], outs: [E], label: '⚡ ×2',
    about: 'Halves a number. Point it at a Power Plant to double its ⚡', make: ([x]) => flat(div(x, 2n)),
  },

  plant: { name: 'Power Plant', color: '#6b7488', dark: '#474f61', ins: [E, S, W, N], outs: [], label: '⚡', about: '', make: () => flat(0n) },
  box: { name: 'Puzzle box', color: '#7d4bb3', dark: '#4d2a75', ins: [E, S, W, N], outs: [], label: '', about: '', make: () => flat(0n) },
  exit: {
    name: 'Exit', color: '#33405c', dark: '#1b2439', ins: [E, S, W, N], outs: [], label: '★',
    about: 'Every ⏱, everything that gets here joins your total', make: () => flat(0n),
  },
};
/** Extra openings from `<piece>.way` upgrades. Extra ways in are optional. */
const WAYS: Partial<Record<NodeType, { kind: 'in' | 'out'; sides: number[] }>> = {
  generator: { kind: 'out', sides: [W, S, N] },
  inc: { kind: 'in', sides: [E] },
  adder: { kind: 'in', sides: [N] },
  multiplier: { kind: 'in', sides: [S] },
  expander: { kind: 'out', sides: [S] },
};
const extra = (t: NodeType, kind: 'in' | 'out', up: Up) => { const w = WAYS[t]; return w?.kind === kind ? w.sides.slice(0, up(`${t}.way`)) : []; };
export const insOf = (t: NodeType, up: Up) => [...NODES[t].ins, ...extra(t, 'in', up)];
export const outsOf = (t: NodeType, up: Up) => [...NODES[t].outs, ...extra(t, 'out', up)];
export const labelOf = (t: NodeType, up: Up) => { const l = NODES[t].label; return typeof l === 'string' ? l : l(up); };
export const aboutOf = (t: NodeType, up: Up) => { const a = NODES[t].about; return typeof a === 'string' ? a : a(up); };

export const BASICS: Basic[] = ['generator', 'inc', 'round', 'pass', 'stacker', 'adder', 'splitter', 'multiplier', 'expander', 'expo'];
export const SPECIALS: Special[] = ['prime', 'concat', 'mirror', 'copier', 'seven', 'square', 'entangler', 'charger'];
/** Special pieces that come more than one at a time, from a chest or the Shop. */
const PACKS: Partial<Record<Special, number>> = { entangler: 2 };
export const packOf = (t: Special) => PACKS[t] ?? 1;
export const isBasic = (t: NodeType): t is Basic => (BASICS as string[]).includes(t);
export const isSpecial = (t: NodeType): t is Special => (SPECIALS as string[]).includes(t);

// ---- New pieces and upgrades ----
/** One thing to win: a piece, or an upgrade that goes on sale. */
export interface Win { at: Num; piece?: Basic; upgrade?: string; /** Upgrades that come along with it. */ also?: string[] }
/**
 * What the Exit must get in one pulse to win each thing, in order. Things are won one at a time and for good.
 * Each is a puzzle: can the pieces so far make this number? So only what changes the numbers is won here. What only makes stars come in faster
 * (criticals, Faster ⏱, cheaper land and so on) goes on sale once enough stars have been earned: see `after`.
 * 3 is three Generators round the Exit, and 5 takes an Incrementer: Generators alone stop at 4. 20 takes a Round Up on every side, and
 * more land: one spiral on the first land gets to 17 and no further. From the Stacker on there are many ways. Piece upgrades only come after that.
 */
export const TRACK: Win[] = [
  { at: 3n, piece: 'inc' },
  { at: 5n, piece: 'round' },
  { at: 20n, piece: 'stacker' },
  { at: 35n, upgrade: 'generator.val', also: ['inc.val'] },
  { at: 55n, piece: 'adder' },
  { at: 130n, upgrade: 'round.val' },
  { at: 200n, upgrade: 'stacker.val' },
  { at: 400n, piece: 'splitter' },
  { at: 1300n, piece: 'multiplier' },
  { at: 4000n, piece: 'expander' },
  { at: pow10(48), piece: 'expo' },
];
/** Everything one win gives. */
export const winIds = (w: Win): string[] => [w.piece ?? w.upgrade!, ...(w.also ?? [])];
const PLACE = new Map(TRACK.flatMap((w, i) => winIds(w).map(id => [id, i] as const)));
/** How many things must be won to have this piece or upgrade. Lower costs and extra ways in or out come along with their piece's levels. */
export const winsFor = (id: string) => (PLACE.get(id) ?? (id.includes('.') ? PLACE.get(`${id.split('.')[0]}.val`) : undefined) ?? -1) + 1;
/** What a pulse must make for the next win. Always at least a tenth more than the best so far, so one big jump can't win several things in a row. Any more than that punishes doing well. The first two are fixed. */
export function goalFor(won: number, best: Num): Num {
  if (won >= TRACK.length) return 0n;
  const at = TRACK[won].at, more = div(mul(best, 11n), 10n);
  if (gte(at, more) || gte(8n, at)) return at;
  if (isBig(more)) return more;
  const round = 10n ** BigInt(Math.max(0, more.toString().length - 2)); // two digits, so it is easy to read
  return num(((more + round - 1n) / round) * round);
}

// ---- Prices ----
/** 10 to the power `zeros`, rounded to two digits so prices are easy to read. */
const nice = (zeros: number): Num => {
  if (!Number.isFinite(zeros)) return tower(3, 1000);
  const whole = Math.floor(zeros);
  return div(mul(BigInt(Math.round(10 ** (zeros - whole) * 10)), pow10(whole)), 10n);
};
/**
 * Prices for endless upgrades. `first` is the zeros in the first price and `more` the zeros the next level adds,
 * and that jump itself grows 8% a level. However big the numbers get, levels keep coming, each worth a little less.
 */
const endless = (first: number, more: number) => (l: number): Num => nice(first + (more * (1.08 ** l - 1)) / 0.08);
export const hasLevel = (t: string): t is (typeof LEVELED)[number] => (LEVELED as readonly string[]).includes(t);
export const levelOf = (t: string, up: Up) => up(`${t}.val`) + 1;

const PRICE: Record<Basic, (owned: number) => bigint> = {
  generator: n => (n === 0 ? 0n : 3n * 2n ** BigInt(n - 1)),
  inc: n => 3n * 2n ** BigInt(n),
  adder: n => 10n * 2n ** BigInt(n),
  stacker: n => 10n * 2n ** BigInt(n),
  round: n => 10n * 2n ** BigInt(n),
  pass: n => 5n * 2n ** BigInt(n),
  splitter: n => 25n * 2n ** BigInt(n),
  multiplier: n => 60n * 2n ** BigInt(n),
  expander: n => 40n * 2n ** BigInt(n),
  expo: n => 10n ** BigInt(50 + 10 * n),
};
export const piecePrice = (t: Basic, owned: number, up: Up): Num => {
  const less = hasLevel(t) ? BigInt(1 + up(`${t}.cheap`)) : 1000n ** BigInt(up(`${t}.cheap`));
  return num((PRICE[t](owned) + less - 1n) / less); // rounded up, so only the first Generator is ever free
};

// ---- Power: the lever that balances the game ----
// Power numbers stay small. What a Power Plant must be fed grows enormously with distance.
/** Every piece that multiplies needs this much power just to be on the board. */
export const POWER: Partial<Record<NodeType, number>> = { stacker: 1, concat: 5, multiplier: 5, expander: 10, expo: 100 };
/** One Exponentiator makes a whole new size of number, so it has to wait for far-away plants. */
export const powerOf = (t: NodeType) => POWER[t] ?? 0;
/**
 * By distance from the Exit: zeros in the number a Power Plant needs each pulse, and the power it gives.
 * Every Expander doubles the zeros, so how fast numbers grow comes down to how many plants are running.
 * An outpost has to be worth building, so each gives a few more than the Expanders that reach its number use.
 */
const PLANTS: [number, number][] = [[1, 5], [1, 5], [2, 5], [9, 17], [25, 32], [58, 55], [160, 80], [350, 100], [800, 120]];
/** Past the table every ring needs one more ten in the tower, starting with a googolplex: one more Exponentiator. */
const plantAt = (d: number): { need: Num; gives: number } => {
  const row = PLANTS[d], beyond = d - PLANTS.length + 1;
  return row ? { need: pow10(row[0]), gives: row[1] } : { need: tower(beyond + 1, 100), gives: 100 * beyond + 60 };
};
// Upgrades only improve plants that are found and fed, so they reward exploring and never replace it.
export const plantNeed = (d: number, up: Up): Num => {
  const less = div(plantAt(d).need, 10n ** BigInt(up('plants.need')));
  return gt(less, 10n) ? less : 10n;
};
export const plantPower = (d: number, up: Up) => plantAt(d).gives + up('plants.power');

// ---- Land ----
export type Feature = 'plant' | 'chest' | 'box' | null;
export const distance = (x: number, y: number) => Math.abs(x) + Math.abs(y);
/** Zeros in the price of the first land in a ring, and how many more each time you buy in it again. */
const LAND: [number, number][] = [[0, 0], [1.3, 0.175], [2.4, 0.15], [3.8, 0.35], [8, 0.9], [23, 2], [62, 5]];
export const landPrice = (d: number, bought: number, less = 1n): Num => {
  if (d >= 10) return tower(d - 8, 40 + 2 * bought);
  const [first, more] = LAND[d] ?? [130 * 2 ** (d - 6), 16];
  return div(nice(first + more * bought), less);
};

/** How many times cheaper land is. */
export const landLess = (up: Up) => BigInt(1 + up('land')) * (up('land.map') ? 10n : 1n);

/** Repeatable random numbers from 0 to 1. */
function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(list: T[], next: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const rings = new Map<string, string[]>();
/** Where a piece of land comes in its ring's shuffled order. What is on it follows from that. */
export function spot(seed: number, x: number, y: number): number {
  const d = distance(x, y), key = `${seed}/${d}`;
  let ring = rings.get(key);
  if (!ring) {
    const spots: string[] = [];
    for (let i = -d; i <= d; i++) { const j = d - Math.abs(i); spots.push(`${i},${j}`); if (j) spots.push(`${i},${-j}`); }
    rings.set(key, (ring = shuffle(spots, random(seed * 31 + d * 7919))));
  }
  return ring.indexOf(`${x},${y}`);
}
/** Puzzle boxes and treasure chests in each ring. Chests are commonest early on, and there are only ever six boxes, all of them close enough to solve by hand. */
const BOXES = [0, 0, 1, 2, 3], CHESTS = [0, 2, 3, 4, 4];
export const BOX_COUNT = 6;
/** What is on a piece of land. Next to the Exit there are two chests and one easy Power Plant, to learn on: it is what the first Stackers run on. Further out a quarter of every ring is Power Plants. */
export function featureAt(seed: number, x: number, y: number): Feature {
  const d = distance(x, y);
  if (!d) return null;
  const plants = d > 1 ? d : 0, boxes = plants + (BOXES[d] ?? 0), chests = boxes + (CHESTS[d] ?? Math.ceil(d / 2)), i = spot(seed, x, y);
  if (d === 1 && i === 3) return 'plant'; // last, so chests stayed where they were when it was added
  return i < plants ? 'plant' : i < boxes ? 'box' : i < chests ? 'chest' : null;
}

// ---- Shop ----
/** Coins for the first of each special piece. Every one bought adds that much again to the next. */
export const COINS: Record<Special, number> = { seven: 4, copier: 6, square: 8, prime: 8, concat: 10, mirror: 5, entangler: 8, charger: 12 };

// ---- Puzzle boxes ----
/** Boxes that take any number of the right kind. */
export type Rule = 'prime' | 'square' | 'triangle' | 'palindrome';
export const RULES: Record<Rule, { label: string; about: string; wrong: string; ok: (n: Num) => boolean }> = {
  prime: { label: 'Prime', about: 'a prime number, like 7 or 13', wrong: 'Not prime', ok: isPrime },
  square: { label: 'Square', about: 'a square number, like 4 or 25', wrong: 'Not square', ok: n => gte(n, 4n) && isSquare(n) },
  triangle: { label: 'Triangle', about: 'a triangle number from 10 up, like 15 or 21', wrong: 'Not a triangle', ok: n => gte(n, 10n) && isSquare(add(mul(n, 8n), 1n)) },
  palindrome: { label: 'Palindrome', about: 'a palindrome: the same forwards and backwards, like 33 or 121', wrong: 'Not a palindrome', ok: n => gte(n, 11n) && cmp(mirror(n), n) === 0 }, // only in Puzzle Mode
};
/** What a box wants: a kind of number, at least so much, both, one exact number, or anything from `least` to `most`. */
export interface Wish { rule?: Rule; least?: Num; most?: Num; want?: Num }
/**
 * What a recipe's box asks for. From 10,000 up the floor only shows the first few digits, so nobody could tell a right number from one a little
 * off. Those boxes take anything with the same first two digits: 20.2No is wanted as "between 20 and 21No".
 */
export function wanted(n: Num): Wish {
  if (!gte(n, 10_000n)) return { want: n, least: undefined, most: undefined };
  if (isBig(n)) return { want: n, least: n, most: n }; // too big for digits: anything that looks the same will do
  const unit = 10n ** BigInt(n.toString().length - 2), least = (n / unit) * unit;
  return { want: n, least, most: least + unit };
}
const alike = (a: Num, b: Num) => short(a) === short(b);
/** "20" and "21No", for a box that takes a range. */
export function ends(w: Wish): [string, string] {
  const [a, b] = [short(w.least!), short(w.most!)], cut = (s: string) => /^([\d.,]+)(.*)$/.exec(s), [x, y] = [cut(a), cut(b)];
  return [x && y && x[2] === y[2] ? x[1] : a, b];
}
/** A box that takes a range, in words. */
export const rangeText = (w: Wish) => (alike(w.least!, w.most!) ? `about ${short(w.most!)}` : `between ${ends(w).join(' and ')}`);
export const opens = (w: Wish, n: Num) => (w.most !== undefined ? (gte(n, w.least!) && gte(w.most, n)) || alike(n, w.least!) || alike(n, w.most) // whatever looks right is right
  : w.rule || w.least !== undefined ? (!w.rule || RULES[w.rule].ok(n)) && gte(n, w.least ?? 0n) : cmp(n, w.want!) === 0 || (gte(n, 10n ** 24n) && alike(n, w.want!)));
/** A puzzle number with every digit, unless it is too long to read. */
export const exact = (v: Num) => (typeof v === 'bigint' && v < 10n ** 24n ? commas(v) : short(v));
/** What is wrong with a number that didn't open a box. */
export const wrongText = (n: Wish, got: Num, want = (n.most !== undefined && cmp(got, n.most) > 0 ? n.most : n.least) ?? n.want!, say = n.most !== undefined ? short : exact) => (n.rule && !RULES[n.rule].ok(got) ? RULES[n.rule].wrong : cmp(got, want) > 0 ? `${say(sub(got, want))} too many` : `${say(sub(want, got))} more!`);

/** What a box wants, short enough for its sign. */
export const signOf = (n: Wish) => (n.most !== undefined ? (ends(n)[1] === short(n.least!) ? short(n.most) : ends(n).join('–')) : n.rule ? `${RULES[n.rule].label}${n.least === undefined ? '' : ` ${exact(n.least)}+`}` : n.least !== undefined ? `${exact(n.least)}+` : exact(n.want!));
/**
 * Boxes that want one exact number. Each is one way to make it: Generator, Incrementer, Stacker, Round Up, Expander, Adder, Multiplier, in the
 * order numbers flow. An Adder or Multiplier takes the last two numbers made. Whatever is left over goes in by different sides.
 * The number is worked out with today's upgrades, so however pieces change there is always an answer.
 */
export const EASY = ['gis gi', 'giis g', 'giis gi', 'gi giis g', 'gri gi', 'gris g', 'giri g'];
export const MEDIUM = ['giie gi', 'gies gi', 'gieii gi', 'gie gi g', 'gri gi m', 'gis grs m', 'grie gi', 'grs gi ar'];
/** Puzzles in the order boxes are found, wherever they are. The first is always "Prime". */
const PUZZLES: (Rule | string[])[] = ['prime', EASY, 'square', MEDIUM, 'triangle', MEDIUM];
export function puzzleAt(seed: number, n: number): { rule: Rule } | { recipe: string } {
  const p = PUZZLES[n % PUZZLES.length];
  return typeof p === 'string' ? { rule: p } : { recipe: p[Math.floor(random(seed * 41 + n * 6151)() * p.length)] };
}
const LETTER: Record<string, Basic> = { g: 'generator', i: 'inc', s: 'stacker', r: 'round', e: 'expander', a: 'adder', m: 'multiplier' };
export function puzzleNumber(recipe: string, up: Up): Num {
  const made: Num[] = [];
  for (const c of recipe.replace(/ /g, '')) { const d = NODES[LETTER[c]]; made.push(d.make(d.ins.length ? made.splice(-d.ins.length) : [], up).val); }
  return sum(made);
}
/** If Generators and Incrementers are both, say, even, then everything they make is too, and nothing is prime. Round Up often breaks the pattern. Gives that number, or 0 if primes can be made. */
export function primeBlock(up: Up, rounds = true): number {
  const g = Number(value('generator', up));
  let a = g;
  for (let b of [Number(value('inc', up)), rounds ? 10 ** Math.floor(up('round.val') / 3) * [5, 10, 20][up('round.val') % 3] : 0]) while (b) [a, b] = [b, a % b];
  return a > 1 && !isPrime(BigInt(g)) ? a : 0;
}

// ---- Prizes ----
/** Objects: upgrades that never go on sale for ★. Puzzle boxes hold the biggest, in an order that depends on the factory. */
const BOX_PRIZES = [['plants.power', 'adder.twins', 'multiplier.way'], ['plants.power', 'expander.way', 'multiplier.ten']];
/** What each treasure chest holds, in the order they are opened, wherever they are. The first gives criticals and the second a new piece to build with. Anything that makes big numbers by itself waits, so it can't take the place of learning to. Entanglers wait until there is a lot of land to reach across: about 13 pieces by the seventh chest. */
export const CHEST_PRIZES = [
  'crit.chance', 'pass', 'coins', 'seven', 'mirror', 'copier', 'entangler', 'square', 'adder.way', 'prime', 'charger', 'concat', 'coins', 'seven.more', 'splitter.cheap', 'mirror.best', 'adder.cheap', 'coins', 'plants.need',
  'multiplier.cheap', 'copier.twice', 'expander.cheap', 'splitter.twice', 'coins', 'plants.need', 'copier', 'expander.cube', 'concat.best', 'plants.need', 'expo.ten', 'expo.twice',
];
/** Coins in the nth chest that holds coins, counting from 0. */
export const chestCoins = (n: number) => Math.min(4 + 2 * n, 12);
/** Every puzzle box has a few coins in it as well as its object. */
export const BOX_COINS = 3;
/** After that, more special pieces and coins, over and over. No more Lucky Sevens: by then 7 is nothing. */
const MORE: (Special | 'coins')[] = ['square', 'concat', 'prime', 'coins', 'entangler', 'charger', 'copier', 'mirror'];
/** What the next box or chest gives: an upgrade's id, a special piece or 'coins'. `found` is the special pieces chests have given so far, and `purses` how many held coins. */
export function nextPrize(from: 'box' | 'chest', seed: number, up: Up, found: Special[], purses = 0): string {
  const have: Record<string, number> = { coins: purses }, given = (t: Special) => Math.ceil(found.filter(x => x === t).length / packOf(t));
  const list = from === 'chest' ? CHEST_PRIZES : BOX_PRIZES.flatMap((part, i) => shuffle(part, random(seed * 13 + i * 7907 + 3)));
  for (const id of list) { have[id] ??= isSpecial(id as NodeType) ? given(id as Special) : up(id); if (have[id]-- <= 0) return id; }
  return MORE[SPECIALS.reduce((n, t) => n + given(t), purses) % MORE.length];
}

// ---- Upgrades ----
export type Group = 'factory' | 'power' | Basic | Special;
export interface UpgradeDef {
  id: string; group: Group; icon: string; name: string;
  /** What it does once `level` more than 0 have been bought: level 0 is the first. `own` is how many there are now, so it can say "4 ➜ 5". */
  about: string | ((level: number, up: Up, own: number) => string); max: number; // Infinity if it never runs out
  price: (level: number) => Num;
  /** Level its piece must reach first. */
  level?: (bought: number) => number;
  /** Stars to have earned, spent or not, before it goes on sale. */
  after?: Num;
  /** Not on sale until this has come out of a chest. */
  from?: string;
  /** An object for the Collection, never on the Upgrades page: it comes out of a chest or a puzzle box, or the Shop. */
  boxed?: boolean;
  /** Its price in the Shop. Only things that are never in a chest or box have one. */
  coins?: number;
  /** The Shop doesn't have it until this piece is won. */
  later?: Basic;
  /** Not in any chest, box or the Shop: something has to happen on the floor. */
  secret?: boolean;
}
const at = (...zeros: number[]) => (l: number) => nice(zeros[l]);
/** "4 ➜ 5", or just "5" if nothing changes. */
const change = (now: string | number, then: string | number) => (`${now}` === `${then}` ? `${then}` : `${now} ➜ ${then}`);
/** How many times less something costs. The first level has nothing to compare with. */
const less = (own: number, l: number) => `${own ? change(own + 1, l + 2) : l + 2} times less than at first`;
const percent = (x: number) => `${+(100 * x).toFixed(1)}%`;
/** Endless: the number on the piece. Everything else about the piece waits for its level. */
const level = (t: (typeof LEVELED)[number], first: number, more: number, about: (value: string) => string): UpgradeDef =>
  ({ id: `${t}.val`, group: t, icon: '⬆️', name: 'Level up', about: (l, _, own) => about(change(fmt(value(t, () => own)), fmt(value(t, () => l + 1)))), max: Infinity, price: endless(first, more) });
const cheap = (t: (typeof LEVELED)[number]): UpgradeDef =>
  ({ id: `${t}.cheap`, group: t, icon: '🏷️', name: `Cheaper ${NODES[t].name}s`, about: (l, _, own) => `${NODES[t].name}s cost ${less(own, l)}`, max: Infinity, price: endless(3.4, 0.7), level: l => l + 3 });
const free = () => 0n;
/** Something for the Collection. It changes one kind of piece, all Power Plants or the whole factory. */
const thing = (id: string, group: Group, icon: string, name: string, about: string, more: { max?: number; coins?: number; later?: Basic; secret?: boolean } = {}): UpgradeDef =>
  ({ id, group, icon, name, about, max: 1, price: free, boxed: true, ...more });

export const UPGRADES: UpgradeDef[] = [
  // Critical chance comes from the first chest. The rest are on sale once enough stars have been earned: a little before anyone could save up for it, so there is something to save for
  { id: 'crit.chance', group: 'factory', icon: '🎯', name: 'Critical chance', about: (l, up, own) => { const chance = (n: number) => critChance(id => (id === 'crit.chance' ? n : up(id))), now = chance(own), then = percent(chance(l + 1)); return `Each ⏱ has a ${now ? change(percent(now), then) : then} chance to set off extra ⏱`; }, max: Infinity, price: l => endless(2, 0.8)(Math.max(0, l - 1)), from: 'crit.chance' },
  { id: 'pulse', group: 'factory', icon: '⏱', name: 'Faster ⏱', about: (l, up, own) => { const every = (n: number) => +pulseSeconds(id => (id === 'pulse' ? n : up(id))).toFixed(2); return `⏱ every ${change(every(own), every(l + 1))} seconds`; }, max: Infinity, price: endless(2.3, 0.75), after: 100n },
  { id: 'away', group: 'factory', icon: '🌙', name: 'Night shift', about: (l, _, own) => `Your factory makes ${change(percent(awayShare(() => own)), percent(awayShare(() => l + 1)))} as much while you are away`, max: Infinity, price: endless(2.5, 0.8), after: 300n },
  { id: 'crit.bonus', group: 'factory', icon: '💥', name: 'Critical bonus', about: (l, up, own) => { const row = (n: number) => critPulses(id => (id === 'crit.bonus' ? n : up(id))); return `A critical fires ${change(row(own), row(l + 1))} ⏱ in a row`; }, max: 48, price: endless(3, 1), after: 600n, from: 'crit.chance' },
  { id: 'land', group: 'factory', icon: '🗺️', name: 'Cheaper land', about: (l, _, own) => `New land costs ${less(own, l)}`, max: Infinity, price: endless(3, 1.4), after: 1000n },
  level('generator', 2.1, 0.78, v => `Generators make ${v}`),
  { id: 'generator.way', group: 'generator', icon: '↔', name: 'More ways out', about: 'Generators send their number out of one more side', max: 3, price: at(4.3, 6.6, 9.6), level: l => [4, 8, 12][l] },
  cheap('generator'),
  level('inc', 2.5, 0.78, v => `Incrementers add ${v}`),
  { id: 'inc.way', group: 'inc', icon: '⇥', name: 'Second way in', about: 'Incrementers can join two numbers', max: 1, price: at(4.8), level: () => 5 },
  cheap('inc'),
  level('stacker', 3.5, 1.8, v => `Stackers multiply by ${v}`),
  cheap('stacker'),
  { ...level('round', 0, 0, v => `Round Ups go to the ${v} times table`), price: l => (l ? endless(4.7, 6)(l - 1) : nice(2.8)) }, // from 5 to 10 is a small step
  cheap('round'),

  // Puzzle boxes
  thing('adder.twins', 'adder', '🐰', 'Bunny ears', 'If all the numbers going into an Adder are the same, the answer gets 10 times bigger'),
  thing('multiplier.way', 'multiplier', '🔱', 'Trident', 'Multipliers can multiply three numbers'),
  thing('multiplier.ten', 'multiplier', '🔍', 'Giant magnifying glass', 'Multipliers make their answer 10 times bigger'),
  thing('expander.way', 'expander', '🚪', 'Secret door', 'Expanders send their number out of two sides'),
  thing('plants.power', 'power', '🔋', 'Big battery', 'Every working Power Plant gives 1 more ⚡', { max: 2 }),
  // Chests
  thing('adder.way', 'adder', '🐙', 'Helpful octopus', 'Adders can add three numbers'),
  thing('adder.cheap', 'adder', '🐷', 'Piggy bank', 'Adders cost 1,000 times less'),
  thing('splitter.cheap', 'splitter', '✂️', 'Golden scissors', 'Splitters cost 1,000 times less'),
  thing('splitter.twice', 'splitter', '🦋', 'Butterfly wings', 'Splitters make their number 2 times bigger'),
  thing('multiplier.cheap', 'multiplier', '🎟️', 'Golden ticket', 'Multipliers cost 1,000 times less'),
  thing('expander.cheap', 'expander', '🎈', 'Party balloon', 'Expanders cost 1,000 times less'),
  thing('expander.cube', 'expander', '🧊', 'Ice cube', 'Expanders use the number three times: X × X × X'),
  thing('expo.ten', 'expo', '🧪', 'Growing potion', 'Exponentiators make X 10 times bigger first'),
  thing('expo.twice', 'expo', '👓', 'Double glasses', 'Exponentiators double Y first'),
  thing('seven.more', 'seven', '🧦', 'Lucky socks', 'Lucky Sevens make 77'),
  thing('mirror.best', 'mirror', '🪞', 'Magic mirror', 'Mirrors only turn a number around if that makes it bigger'),
  thing('copier.twice', 'copier', '📸', 'Magic camera', 'Copiers make their number 2 times bigger'),
  thing('concat.best', 'concat', '🍯', 'Sticky honey', 'Concatenators put two numbers in the order that makes more'),
  thing('plants.need', 'power', '🍱', 'Lunch box', 'Power Plants need 10 times less', { max: 3 }),
  // Only by making one
  thing('hole', 'entangler', '🕳️', 'Black hole', 'Entanglers multiply all their numbers together instead of adding them. You made it by feeding one Entangler into another!', { secret: true }),
  // The Shop
  thing('away.bear', 'factory', '🧸', 'Sleepy bear', 'Your factory makes 2 times as much while you are away', { coins: 6 }),
  thing('crit.clover', 'factory', '🍀', 'Four-leaf clover', '5% more chance of a critical each ⏱', { coins: 8 }),
  thing('pulse.shoes', 'factory', '👟', 'Speedy shoes', 'Each ⏱ takes 10% less time', { coins: 10 }),
  thing('land.map', 'factory', '🧭', 'Golden compass', 'New land costs 10 times less', { coins: 10, later: 'multiplier' }),
  thing('crit.gloves', 'factory', '🥊', 'Boxing gloves', 'Criticals hit harder: they fire 3 more ⏱', { coins: 12 }),
  thing('prime.more', 'prime', '👑', 'Prime crown', 'Prime Engines make primes 100 times bigger, instead of 10', { coins: 12 }),
  thing('square.more', 'square', '🧇', 'Perfect waffle', 'Square Engines make squares 100 times bigger, instead of 25', { coins: 12 }),
];
/** Upgrades bought with ★ on the Upgrades page, and objects for the Collection. */
export const FOR_SALE = UPGRADES.filter(u => !u.boxed), THINGS = UPGRADES.filter(u => u.boxed);
export const placeOf = (u: UpgradeDef): 'shop' | 'box' | 'chest' | 'secret' => (u.secret ? 'secret' : u.coins ? 'shop' : BOX_PRIZES.flat().includes(u.id) ? 'box' : 'chest');
export const upgradeAbout = (u: UpgradeDef, level: number, up: Up) => (typeof u.about === 'string' ? u.about : u.about(Math.min(level, u.max - 1), up, up(u.id)));
/** Always a little faster, but never quite a quarter of a second. */
export const pulseSeconds = (up: Up) => (0.25 + 4.75 / (1 + 0.4 * up('pulse'))) * (up('pulse.shoes') ? 0.9 : 1);
/** How often a pulse is critical. The first level, from the first chest, is 1 in 20. Levels add less and less, and never quite reach 6 in 10. */
/** How much of its usual a factory makes while nobody is there: 1% at first, creeping up on 100%. */
export const awayShare = (up: Up) => 0.01 + (0.99 * up('away')) / (up('away') + 10);
export const critChance = (up: Up) => (0.6 * up('crit.chance')) / (up('crit.chance') + 11) + 0.05 * up('crit.clover');
/** How many pulses a critical fires in a row, counting the one that started it. */
export const critPulses = (up: Up) => 2 + up('crit.bonus') + 3 * up('crit.gloves');
/** Seconds before the nth extra pulse of a critical. They come faster and faster, and always faster than the ⏱ itself. */
export const critGap = (nth: number) => Math.max(0.06, 0.17 * 0.9 ** (nth - 1));
