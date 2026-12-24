// Things to be proud of. Each pays coins once, and coins buy special pieces in the Shop.
// Nothing here can be missed for good: every one is about the factory as it is now, or a count that only goes up.
import { BASICS, CHUNK, FOR_SALE, SPECIALS, THINGS, critPulses, distance, featureAt, levelOf, plantNeed } from './defs';
import type { GNode, Game } from './game';
import { Num, cmp, gte, isPrime, isSquare, mul, pow10, tower } from './num';

export type Page = 'big' | 'hunt' | 'build' | 'explore' | 'tricks';
export const PAGES: Record<Page, { name: string; color: string }> = {
  big: { name: 'Big numbers', color: '#f2a516' },
  hunt: { name: 'Number hunter', color: '#6a55d9' },
  build: { name: 'Builder', color: '#e5533d' },
  explore: { name: 'Explorer', color: '#2f9e6e' },
  tricks: { name: 'Clever tricks', color: '#1f8fc4' },
};
export interface Achievement {
  id: string; page: Page; icon: string; name: string; about: string; coins: number;
  /** Counting ones say how far along they are; it is done at `to`. */
  count?: (c: Facts) => number; to?: number;
  ok?: (c: Facts) => boolean;
  /** About the exact number one pulse makes. Only looked at when a pulse makes a new number. */
  num?: (n: bigint, digits: string) => boolean;
}

/** What achievements look at, worked out once for all of them. */
export class Facts {
  pieces: GNode[]; busy: GNode[]; exit: GNode;
  /** Pieces feeding each piece. */
  private from = new Map<number, GNode[]>();
  constructor(public g: Game) {
    const all = [...g.nodes.values()];
    this.pieces = all.filter(n => !g.isFixed(n.id));
    this.busy = this.pieces.filter(n => n.useful);
    this.exit = all.find(n => n.type === 'exit')!;
    for (const n of all) for (const f of n.feeds) if (f !== null) this.from.set(f, [...(this.from.get(f) ?? []), n]);
  }
  feeders(n: GNode) { return this.from.get(n.id) ?? []; }
  of(type: string) { return this.busy.filter(n => n.type === type); }
  trick(name: string) { return this.busy.some(n => n.trick === name); }
  /** Numbers arriving at the Exit, one for each side in use. */
  sides(): Num[] { return this.g.running ? this.exit.got.filter((v): v is Num => v !== null) : []; }
  chests() { return [...this.g.chunks].filter(k => { const [x, y] = k.split(',').map(Number); return featureAt(this.g.seed, x, y) === 'chest'; }).length; }
  farthest() { return Math.max(...[...this.g.chunks].map(k => { const [x, y] = k.split(',').map(Number); return distance(x, y); })); }
  plants() { return this.g.running ? this.g.working : 0; }
  /** Pieces in the longest line into the Exit. */
  line() {
    const deep = new Map<number, number>();
    const depth = (n: GNode): number => {
      if (!deep.has(n.id)) { deep.set(n.id, 0); deep.set(n.id, 1 + Math.max(0, ...this.feeders(n).filter(f => f.useful).map(depth))); }
      return deep.get(n.id)!;
    };
    return depth(this.exit) - 1;
  }
  /** Everything a piece's number came from, itself included. */
  roots(n: GNode, seen = new Set<GNode>()): Set<GNode> { if (!seen.has(n)) { seen.add(n); this.feeders(n).forEach(f => this.roots(f, seen)); } return seen; }
  loop() { return this.pieces.some(n => n.made === null && this.feeders(n).some(f => this.roots(f).has(n))); }
  /** One number split in two, then added back together. */
  reunion() {
    return this.of('adder').some(n => {
      const [a, b] = this.feeders(n).map(f => this.roots(f));
      return !!b && [...a].some(x => (x.type === 'splitter' || x.type === 'copier') && b.has(x));
    });
  }
  /** Lands with a busy piece on all nine squares. */
  full() {
    const n = new Map<string, number>();
    for (const p of this.busy) { const k = `${Math.floor(p.cx / CHUNK)},${Math.floor(p.cy / CHUNK)}`; n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n.values()].filter(x => x === CHUNK * CHUNK).length;
  }
  makes(n: Num) { return this.g.running && gte(this.g.gain, n); }
}

/** Is n one of a list that keeps growing? */
const among = (n: bigint, first: bigint, next: (x: bigint, i: number) => bigint) => { let x = first; for (let i = 0; x < n; i++) x = next(x, i); return x === n; };
function isCube(n: bigint) {
  let lo = 1n, hi = 10n ** BigInt(Math.ceil(n.toString().length / 3));
  while (lo < hi) { const mid = (lo + hi) / 2n; if (mid ** 3n < n) lo = mid + 1n; else hi = mid; }
  return lo ** 3n === n;
}
function isFibonacci(n: bigint) { let a = 1n, b = 1n; while (b < n) [a, b] = [b, a + b]; return b === n; }
const PERFECT = [5n, 7n, 13n, 17n, 19n, 31n, 61n, 89n, 107n, 127n].map(p => 2n ** (p - 1n) * (2n ** p - 1n));
const steps = (d: string, by: number) => [...d].every((x, i) => !i || Number(x) - Number(d[i - 1]) === by);
/** Checking that a longer number is prime takes too long to do in the middle of a pulse. */
const SMALL = 10n ** 60n;
const made = (id: string, icon: string, name: string, about: string, coins: number, at: Num): Achievement => ({ id, page: 'big', icon, name, about: `Make ${about} ★ in one ⏱`, coins, ok: c => c.makes(at) });
const hunt = (id: string, icon: string, name: string, about: string, coins: number, num: Achievement['num']): Achievement => ({ id, page: 'hunt', icon, name, about, coins, num });
const count = (page: Page, id: string, icon: string, name: string, about: string, coins: number, to: number, n: (c: Facts) => number): Achievement => ({ id, page, icon, name, about, coins, to, count: n });
const feat = (page: Page, id: string, icon: string, name: string, about: string, coins: number, ok: (c: Facts) => boolean): Achievement => ({ id, page, icon, name, about, coins, ok });
const stat = (id: string) => (c: Facts) => c.g.stats[id] ?? 0;
/** Different objects owned. */
const things = (c: Facts) => THINGS.filter(u => c.g.up(u.id)).length;
const level = (t: string) => (c: Facts) => levelOf(t, c.g.up);

export const ACHIEVEMENTS: Achievement[] = [
  made('n10', '🔟', 'Ten!', '10', 1, 10n),
  made('n100', '💯', 'One hundred', '100', 1, 100n),
  made('n1k', '🚲', 'One thousand', '1,000', 1, 1000n),
  made('n1m', '🚗', 'Millionaire', '1 million', 1, pow10(6)),
  made('n1t', '🚀', 'Trillions', '1 trillion', 1, pow10(12)),
  made('n48', '🪐', 'Out of this world', 'a 1 with 48 zeros', 2, pow10(48)),
  made('ngoogol', '🌌', 'Googol!', '1 googol', 3, pow10(100)),
  made('n1000', '♾️', 'A thousand zeros', 'a 1 with 1,000 zeros', 4, tower(1, 1000)),
  made('nplex', '👑', 'Googolplex!', '1 googolplex', 10, tower(2, 100)),

  hunt('prime3', '🥚', 'Prime time', 'Send the ★ a prime number over 1,000', 2, n => n > 1000n && n < SMALL && isPrime(n)),
  hunt('prime7', '🐣', 'Prime giant', 'Send the ★ a prime number over 1 million', 4, n => n > 1_000_000n && n < SMALL && isPrime(n)),
  hunt('square', '🟦', 'Super square', 'Send the ★ a square number over 1,000 that is odd, like 33 × 33', 2, n => n > 1000n && n % 2n === 1n && isSquare(n)),
  hunt('cube', '🧊', 'Cube it', 'Send the ★ a cube number over 1,000, like 11 × 11 × 11', 2, n => n > 1000n && isCube(n)),
  hunt('triangle', '🔺', 'Pointy', 'Send the ★ a triangle number over 1,000', 2, n => n > 1000n && isSquare(8n * n + 1n)),
  hunt('two', '🐇', 'Double double', 'Send the ★ a number from 1, 2, 4, 8… that is over 1,000', 2, n => n > 1000n && (n & (n - 1n)) === 0n),
  hunt('three', '☘️', 'Triple triple', 'Send the ★ a number from 1, 3, 9, 27… that is over 1,000', 3, n => n > 1000n && among(n, 1n, x => x * 3n)),
  hunt('fib', '🐚', 'Seashell number', 'Send the ★ a number from 1, 2, 3, 5, 8, 13… that is over 1,000. Each is the last two added', 3, n => n > 1000n && isFibonacci(n)),
  hunt('fact', '🎆', 'Countdown times', 'Send the ★ a number like 5 × 4 × 3 × 2 × 1, over 1,000', 3, n => n > 1000n && among(n, 1n, (x, i) => x * BigInt(i + 2))),
  hunt('perfect', '💎', 'Perfect number', 'Send the ★ 496, 8,128 or a bigger perfect number', 5, n => PERFECT.includes(n)),
  hunt('zeros', '🥯', 'So many zeros', 'Send the ★ a 1 with only zeros after it, 10,000 or more', 2, (_, d) => /^10{4,}$/.test(d)),
  hunt('exact', '🎯', 'Exactly a googol', 'Send the ★ exactly 1 googol, not one more', 8, n => n === 10n ** 100n),
  hunt('pal', '🦋', 'Same both ways', 'Send the ★ a number of 5 digits or more that reads the same backwards', 2, (_, d) => d.length >= 5 && d === [...d].reverse().join('')),
  hunt('rep3', '👯', 'All the same', 'Send the ★ a number like 111 or 7,777', 2, (_, d) => d.length >= 3 && /^(.)\1+$/.test(d)),
  hunt('rep6', '🎰', 'Jackpot', 'Send the ★ 6 digits or more, all the same', 5, (_, d) => d.length >= 6 && /^(.)\1+$/.test(d)),
  hunt('up3', '📈', 'Counting up', 'Send the ★ a number like 123 or 4,567', 2, (_, d) => d.length >= 3 && steps(d, 1)),
  hunt('up5', '🪜', 'Climbing high', 'Send the ★ 5 digits or more that count up', 5, (_, d) => d.length >= 5 && steps(d, 1)),
  hunt('down', '📉', 'Blast off', 'Send the ★ a number that counts down, like 321', 2, (_, d) => d.length >= 3 && steps(d, -1)),
  hunt('all10', '🌈', 'Every digit', 'Send the ★ a 10-digit number that uses 0 to 9 once each', 8, (_, d) => d.length === 10 && new Set(d).size === 10),
  hunt('even', '🥁', 'Even steven', 'Send the ★ 6 digits or more, every one even, with no zeros', 3, (_, d) => /^[2468]{6,}$/.test(d)),
  hunt('odd', '🦆', 'Odd one out', 'Send the ★ 6 digits or more, every one odd', 3, (_, d) => /^[13579]{6,}$/.test(d)),
  hunt('sum', '🧮', 'Digit adder', 'Send the ★ a number whose digits add up to exactly 100', 3, (_, d) => [...d].reduce((a, x) => a + Number(x), 0) === 100),

  count('build', 'busy20', '🧱', 'Busy factory', 'Have 20 pieces working at once', 1, 20, c => c.busy.length),
  count('build', 'busy75', '🏭', 'Huge factory', 'Have 75 pieces working at once', 3, 75, c => c.busy.length),
  count('build', 'busy150', '🏙️', 'Number city', 'Have 150 pieces working at once', 5, 150, c => c.busy.length),
  count('build', 'line10', '🐛', 'Long line', 'Make a line of 10 pieces into the ★', 1, 10, c => c.line()),
  count('build', 'line25', '🐍', 'Snake', 'Make a line of 25 pieces into the ★', 3, 25, c => c.line()),
  count('build', 'line40', '🐉', 'Dragon', 'Make a line of 40 pieces into the ★', 5, 40, c => c.line()),
  count('build', 'sides', '🧭', 'Every side', 'Use all 4 sides of the ★', 1, 4, c => c.sides().length),
  count('build', 'full', '🧩', 'No gaps', 'Fill all 9 squares of a land with working pieces', 2, 1, c => c.full()),
  count('build', 'full4', '🖼️', 'Wall to wall', 'Fill 4 lands with working pieces', 5, 4, c => c.full()),
  count('build', 'kinds', '🎨', 'All together now', `Have ${BASICS.length - 1} different kinds of piece working at once, not counting special ones`, 3, BASICS.length - 1, c => new Set(c.busy.filter(n => (BASICS as string[]).includes(n.type)).map(n => n.type)).size),
  count('build', 'up1', '🔧', 'Better and better', 'Buy an upgrade', 1, 1, c => Number(FOR_SALE.some(u => c.g.up(u.id)))),
  count('build', 'gen10', '🌞', 'Super Generators', 'Get Generators to level 10', 1, 10, level('generator')),
  count('build', 'gen50', '☀️', 'Mega Generators', 'Get Generators to level 50', 4, 50, level('generator')),
  count('build', 'inc50', '➕', 'Plus power', 'Get Incrementers to level 50', 4, 50, level('inc')),
  count('build', 'sta30', '✖️', 'Times power', 'Get Stackers to level 30', 4, 30, level('stacker')),
  count('build', 'fast', '⏩', 'Super speedy', 'Get Faster ⏱ to level 40', 4, 40, c => c.g.up('pulse')),
  count('build', 'wish', '❤️', 'Wish come true', 'Buy an upgrade you wished for', 1, 1, stat('wishes')),
  count('build', 'turns', '🌀', 'Dizzy', 'Turn pieces 100 times', 2, 100, stat('turns')),
  count('build', 'moves', '🚚', 'Moving day', 'Move pieces 50 times', 2, 50, stat('moves')),

  count('explore', 'land1', '🚩', 'New land', 'Buy some land', 1, 1, c => c.g.chunks.size - 1),
  count('explore', 'land45', '🗺️', 'Land lover', 'Buy 45 lands', 3, 45, c => c.g.chunks.size - 1),
  count('explore', 'land60', '🌍', 'World owner', 'Buy 60 lands', 5, 60, c => c.g.chunks.size - 1),
  count('explore', 'far5', '🥾', 'Long walk', 'Own land 5 steps from the start', 2, 5, c => c.farthest()),
  count('explore', 'far8', '🧗', 'The edge of the map', 'Own land 8 steps from the start', 5, 8, c => c.farthest()),
  count('explore', 'chest1', '🧰', 'Treasure!', 'Open a treasure chest', 1, 1, c => c.chests()),
  count('explore', 'chest10', '🏴‍☠️', 'Pirate', 'Open 10 treasure chests', 3, 10, c => c.chests()),
  count('explore', 'chest15', '🦜', 'Pirate captain', 'Open 15 treasure chests', 4, 15, c => c.chests()),
  count('explore', 'box1', '🔓', 'Puzzle solver', 'Open a puzzle box', 1, 1, c => c.g.opened),
  count('explore', 'box3', '🧠', 'Puzzle star', 'Open 3 puzzle boxes', 3, 3, c => c.g.opened),
  count('explore', 'box6', '🎓', 'Puzzle master', 'Open all 6 puzzle boxes', 6, 6, c => c.g.opened),
  count('explore', 'plant1', '💡', 'Lights on', 'Get a Power Plant working', 1, 1, c => c.plants()),
  count('explore', 'plant5', '🔌', 'Power up', 'Have 5 Power Plants working', 2, 5, c => c.plants()),
  count('explore', 'plant10', '🌩️', 'Lightning storm', 'Have 10 Power Plants working', 5, 10, c => c.plants()),
  feat('explore', 'over', '🍕', 'Too full!', 'Give a Power Plant a googol times what it needs', 5, c => [...c.g.nodes.values()].some(n => n.type === 'plant' && gte(n.made!, mul(plantNeed(c.g.plantDistance(n), c.g.up), pow10(100))))),
  count('explore', 'six', '🏅', 'Collector', `Own all ${SPECIALS.length} kinds of special piece`, 4, SPECIALS.length, c => SPECIALS.filter(t => c.g.isUnlocked(t)).length),
  count('explore', 'shop', '🛍️', 'Shopper', 'Buy something in the Shop', 1, 1, c => Number(c.g.spent > 0)),
  count('explore', 'obj12', '🎒', 'Full pockets', 'Have 12 different objects in your Collection', 3, 12, things),
  count('explore', 'obj18', '🧳', 'Packed suitcase', 'Have 18 different objects in your Collection', 5, 18, things),
  count('explore', 'objall', '🏛️', 'Museum', 'Have every object there is', 8, THINGS.length, things),

  feat('tricks', 'four', '🍀', 'Four of a kind', 'Send the ★ the same number on all 4 sides, 100 or more', 3, c => { const s = c.sides(); return s.length === 4 && s.every(v => gte(v, 100n) && cmp(v, s[0]) === 0); }),
  feat('tricks', 'row', '🎲', 'In a row', 'Send the ★ 4 numbers that go in order, like 5, 6, 7 and 8', 4, c => { const s = c.sides(); if (s.length < 4 || s.some(v => typeof v !== 'bigint')) return false; const o = (s as bigint[]).sort((a, b) => (a < b ? -1 : 1)); return o.every((v, i) => v === o[0] + BigInt(i)); }),
  feat('tricks', 'primes4', '🥇', 'Four primes', 'Send the ★ a different prime number on each side', 5, c => { const s = c.sides(); return s.length === 4 && new Set(s).size === 4 && s.every(v => typeof v === 'bigint' && v < SMALL && isPrime(v)); }),
  feat('tricks', 'tiny', '🐜', 'Small but mighty', 'Make 1,000 ★ in one ⏱ with 5 pieces or fewer on the floor', 3, c => c.makes(1000n) && c.pieces.length <= 5),
  feat('tricks', 'tiny6', '🐁', 'Tiny titan', 'Make 1 million ★ in one ⏱ with 6 pieces or fewer on the floor', 5, c => c.makes(pow10(6)) && c.pieces.length <= 6),
  feat('tricks', 'noinc', '🚫', 'No pluses', 'Make 1,000 ★ in one ⏱ with no Incrementers on the floor', 2, c => c.makes(1000n) && !c.pieces.some(n => n.type === 'inc')),
  feat('tricks', 'green', '🌱', 'No power needed', 'Make 1 million ★ in one ⏱ without using any ⚡', 4, c => c.makes(pow10(6)) && !c.g.demand),
  feat('tricks', 'clean', '✨', 'Nothing wasted', 'Have 60 pieces or more, with every one working', 4, c => c.pieces.length >= 60 && c.busy.length === c.pieces.length),
  feat('tricks', 'loop', '🎠', 'Merry-go-round', 'Join pieces in a loop that goes round and round', 2, c => c.loop()),
  feat('tricks', 'split', '🤝', 'Together again', 'Split a number in two, then add both parts back together', 3, c => c.reunion()),
  feat('tricks', 'copy', '🖨️', 'Copy that', 'Use all 3 ways out of a Copier', 2, c => c.of('copier').some(n => n.feeds.length >= 3 && n.feeds.every(f => f !== null && c.g.nodes.get(f)!.useful))),
  feat('tricks', 'pengine', '🔮', 'Prime power', 'Get a Prime Engine to do its trick', 2, c => c.trick('prime')),
  feat('tricks', 'sengine', '🪄', 'Square power', 'Get a Square Engine to do its trick', 2, c => c.trick('square')),
  feat('tricks', 'twins', '👭', 'Twin magic', 'Get Adders to do their twin trick', 2, c => c.trick('twins')),
  feat('tricks', 'both', '🪞', 'Mirror, mirror', 'Send a number through 2 Mirrors, one after the other', 4, c => c.of('mirror').some(n => c.feeders(n).some(f => f.type === 'mirror'))),
  feat('tricks', 'sevens', '🎱', 'Seven heaven', 'Have 2 Lucky Sevens working at once', 3, c => c.of('seven').length >= 2),
  feat('tricks', 'expo2', '🌋', 'Tower power', 'Send one Exponentiator into another', 5, c => c.g.running && c.of('expo').some(n => c.feeders(n).some(f => f.type === 'expo'))),
  feat('tricks', 'beam', '🛸', 'Beam me up', 'Get a number out of an Entangler with nothing going in', 2, c => c.of('entangler').some(n => n.got[0] === null)),
  feat('tricks', 'tangle4', '🕸️', 'Tangled web', 'Have 4 Entanglers all sharing their numbers', 4, c => c.of('entangler').filter(n => n.shares).length >= 4),
  feat('tricks', 'dark', '🔦', 'Lights out', 'Use too much ⚡ and stop the whole factory', 1, c => c.g.short),
  feat('tricks', 'hole', '🌌', 'Point of no return', 'Make something swallow your whole factory', 3, c => c.g.up('hole') > 0),
  feat('tricks', 'charge', '🔌', 'Supercharged', 'Get double ⚡ from a Power Plant', 2, c => c.g.running && [...c.g.nodes.values()].some(n => !!n.boost && n.power > 0)),
  feat('tricks', 'glue', '🖇️', 'Sticky numbers', 'Get a Concatenator to stick two numbers together', 2, c => c.of('concat').length > 0),
  count('tricks', 'crit1', '🎯', 'Critical!', 'Get a critical', 1, 1, stat('criticals')),
  count('tricks', 'crit2000', '💥', 'Super critical', 'Get 2,000 criticals', 3, 2000, stat('criticals')),
  feat('tricks', 'crit8', '🚀', 'Knockout', 'Have criticals that fire 30 ⏱ in a row', 4, c => critPulses(c.g.up) >= 30),
  count('tricks', 'pulse', '⏰', 'Tick tock', 'Let ⏱ go round 5,000 times', 2, 5000, stat('pulses')),
];
export const coinsFor = (got: Set<string>) => ACHIEVEMENTS.reduce((n, a) => n + (got.has(a.id) ? a.coins : 0), 0);
export const doneBy = (a: Achievement, c: Facts) => (a.count ? a.count(c) >= a.to! : !!a.ok?.(c));
