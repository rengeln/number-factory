import { expect, test } from 'vitest';
import { opens, wanted, rangeText, signOf, wrongText, labelOf, BASICS, EASY, MEDIUM, E, N, NODES, NodeType, S, SPECIALS, BOX_COUNT, RULES, Rule, TRACK, UPGRADES, W, distance, featureAt, goalFor, landPrice, plantNeed, plantPower, powerOf, nextPrize, packOf, primeBlock, awayShare, winsFor, puzzleNumber, spot, CHEST_PRIZES, Special, THINGS, value, critChance, critGap, critPulses, STEP, piecePrice } from '../src/defs';
import { Big, Num, add, div, fmt, gt, gte, isPrime, mul, num, pow, pow10, sub, tower } from '../src/num';
import { Game } from '../src/game';
import { fromText, toText } from '../src/save';
import { ACHIEVEMENTS } from '../src/achievements';
import { play } from './player';
import { POOL, layout } from './puzzle';

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.step(0.05); };
const only = (g: Game, type: NodeType) => [...g.nodes.values()].find(n => n.type === type)!;
/** Lots of land and money, every piece unlocked, no pieces on the floor. */
function rich(ups: Record<string, number> = {}) {
  const g = Game.fresh(1);
  g.remove(only(g, 'generator').id);
  g.total = 10n ** 300n;
  g.offer = u => ({ levels: 1, cost: u.price(g.up(u.id)) }); // one at a time, so numbers are easy to follow
  g.best = 10n ** 60n; g.won = TRACK.length; g.goal = 0n;
  g.ups = { ...ups };
  for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) g.claim(x, y);
  g.found = [...SPECIALS];
  g.solve();
  return g;
}
const put = (g: Game, t: NodeType, x: number, y: number, rot = 0) => { const n = g.build(t, x, y, rot)!; expect(n).not.toBeNull(); return n; };
const makes = (t: NodeType, ...got: (number | bigint)[]) => { const r = NODES[t].make(got.map(BigInt), () => 0); return [Number(r.val), r.trick]; };
/** Squares around a Power Plant or the Exit, by offset from it. */
const around = (g: Game, n: { cx: number; cy: number }, list: [NodeType, number, number, number][]) => list.map(([t, x, y, r]) => put(g, t, n.cx + x, n.cy + y, r));
/** Fills the 8 squares round a building with a clockwise spiral that makes 22, or 150 at level 30, and needs no power. */
const SPIRAL: [NodeType, number, number, number][] = [['generator', -1, 0, N], ['inc', -1, -1, N], ['round', 0, -1, E], ['inc', 1, -1, E], ['round', 1, 0, S], ['inc', 1, 1, S], ['inc', 0, 1, W]];
/** The other way round, with Expanders on the corners: 100 million. */
const BIG: [NodeType, number, number, number][] = [['generator', -1, 0, S], ['expander', -1, 1, S], ['round', 0, 1, E], ['expander', 1, 1, E], ['round', 1, 0, N], ['expander', 1, -1, N], ['expander', 0, -1, W]];

test('basic pieces', () => {
  expect(makes('generator')).toEqual([1, undefined]);
  expect(makes('inc', 6)).toEqual([7, undefined]);
  expect(makes('adder', 3, 4)).toEqual([7, undefined]);
  expect(makes('stacker', 6)).toEqual([12, undefined]);
  expect([3, 10, 11, 120].map(x => makes('round', x)[0])).toEqual([5, 10, 15, 120]); // what is round already stays
  expect([0, 1, 2, 3, 4, 5, 7].map(l => NODES.round.make([3n], () => l).val)).toEqual([5n, 10n, 20n, 50n, 100n, 200n, 1000n]);
  expect(makes('splitter', 5)).toEqual([5, undefined]);
  expect(makes('multiplier', 6, 7)).toEqual([42, undefined]);
  expect(makes('expander', 6)).toEqual([36, undefined]);
  expect(makes('expo', 2, 10)).toEqual([1024, undefined]);
});
test('special pieces', () => {
  expect(makes('prime', 7)).toEqual([70, 'prime']);
  expect(makes('prime', 9)).toEqual([9, undefined]);
  expect(makes('square', 9)).toEqual([225, 'square']);
  expect(makes('square', 7)).toEqual([7, undefined]);
  expect(makes('concat', 12, 34)).toEqual([1234, undefined]);
  expect(makes('mirror', 12)).toEqual([21, undefined]);
  expect(makes('copier', 5)).toEqual([5, undefined]);
  expect(makes('seven')).toEqual([7, undefined]);
});
test('turning the first generator once feeds the exit, one pulse every 5 seconds', () => {
  const g = Game.fresh();
  expect(g.gain).toBe(0n);
  g.rotate(only(g, 'generator').id);
  run(g, 4.9); expect(g.total).toBe(0n);
  run(g, 0.2); expect(g.total).toBe(1n);
  run(g, 20); expect(g.total).toBe(5n);
});
test('3x3 pinwheel makes 8 a pulse with no power', () => {
  const g = rich();
  for (const [x, y, r] of [[0, 0, E], [2, 0, S], [2, 2, W], [0, 2, N]]) put(g, 'generator', x, y, r);
  for (const [x, y, r] of [[1, 0, E], [2, 1, S], [1, 2, W], [0, 1, N]]) put(g, 'inc', x, y, r);
  expect([g.gain, g.demand]).toEqual([8n, 0]);
});
test('concatenator reads left to right, copier feeds three ways', () => {
  const g = rich();
  expect(g.spare('concat')).toBeGreaterThan(0);
  put(g, 'concat', 1, 0); put(g, 'generator', 0, 0, E); put(g, 'inc', 2, 0, S); put(g, 'generator', 2, -1, S);
  expect(g.gain).toBe(12n);
  const c = put(g, 'copier', 1, -4); put(g, 'generator', 0, -4);
  for (const [x, y, r] of [[2, -4, E], [1, -5, N], [1, -3, S]]) put(g, 'stacker', x, y, r);
  expect(c.feeds.every(f => f !== null)).toBe(true);
});
test('powerful pieces need fixed power, and running short stops the factory', () => {
  const g = rich({ 'round.val': 1 });
  const made = around(g, only(g, 'exit'), BIG);
  expect(g.gain).toBe(100_000_000n);
  expect(made.filter(n => n.type === 'expander').map(n => n.power)).toEqual([10, 10, 10, 10]); // whatever the number
  expect([g.demand, g.supply, g.running]).toEqual([40, 0, false]);
  const before = g.total;
  run(g, 20); expect(g.total).toBe(before);
  expect(g.collectAway(1000)).toBe(0n);
  for (const n of made.filter(n => n.type === 'expander').slice(1)) g.remove(n.id);
  const [plant, other] = [...g.nodes.values()].filter(n => n.type === 'plant' && g.plantDistance(n) === 2);
  around(g, plant, SPIRAL); around(g, other, SPIRAL);
  expect([plant.made, plant.power, g.running]).toEqual([22n, 0, false]); // the nearest plants need 100
  g.ups = { 'generator.val': 29, 'inc.val': 29 }; g.solve();
  expect([plant.made, plant.power, g.demand, g.running]).toEqual([536872662n, 5, 10, true]); // two of them run one Expander;
});
test('a powerful piece needs power even when nothing reaches it', () => {
  const g = rich();
  put(g, 'expander', 6, 6);
  expect([g.demand, g.running]).toEqual([powerOf('expander'), false]);
});
test('only pieces that multiply need power', () => {
  const needy = [...BASICS, ...SPECIALS].filter(t => powerOf(t) > 0);
  expect(needy.sort()).toEqual(['concat', 'expander', 'expo', 'multiplier', 'stacker']);
});
test('a plant with too little input gives nothing', () => {
  const g = rich();
  const plant = [...g.nodes.values()].find(n => n.type === 'plant' && g.plantDistance(n) === 2)!;
  around(g, plant, [['generator', -1, 0, E]]);
  expect([plant.made, plant.power, g.supply]).toEqual([1n, 0, 0]);
});
test('plant needs explode with distance while power stays small', () => {
  for (let d = 2; d <= 30; d++) expect(gte(plantNeed(d, () => 0), pow(plantNeed(d - 1, () => 0), 2n))).toBe(true);
  for (let d = 1; d <= 50; d++) { expect(plantPower(d, () => 0)).toBeGreaterThan(0); expect(plantPower(d, () => 0)).toBeLessThan(5000); }
});
test('every ring has plants, boxes and chests, always in the same places', () => {
  for (const seed of [0, 1, 42, 999_999]) for (let d = 1; d <= 5; d++) {
    const all = [];
    for (let x = -d; x <= d; x++) for (let y = -d; y <= d; y++) if (distance(x, y) === d) all.push(featureAt(seed, x, y));
    expect(all.length).toBe(4 * d);
    expect(all.filter(f => f === 'plant').length).toBe(d); // the one next to the Exit is to learn on
    expect(all.filter(f => f === 'box').length).toBe([0, 0, 1, 2, 3][d] ?? 0);
    expect(all.filter(f => f === 'chest').length).toBe([0, 2, 3, 4, 4][d] ?? Math.ceil(d / 2));
  }
  expect(featureAt(5, 0, 0)).toBeNull();
});
test('special pieces from chests are limited', () => {
  const g = Game.fresh(7); g.total = 10n ** 9n; g.ups = { 'crit.chance': 1, pass: 1 }; g.purses = 1; // three chests opened
  const [x, y] = g.frontier().find(c => g.feature(...c) === 'chest')!;
  expect(g.found).toEqual([]);
  const got = g.buyChunk(x, y);
  expect(got).toEqual({ found: { special: g.found[0] } });
  const kind = g.found[0], n = put(g, kind, 0, 0);
  expect(g.spare(kind)).toBe(0);
  expect(g.build(kind, 2, 0)).toBeNull();
  const before = g.total; g.remove(n.id);
  expect([g.spare(kind), g.total]).toEqual([1, before]);
  expect(g.build(SPECIALS.find(t => t !== kind)!, 0, 0)).toBeNull();
});
test('one upgrade changes every piece of its kind, and new ones too', () => {
  const g = rich();
  put(g, 'generator', 0, 1, E); put(g, 'generator', 2, 1, W);
  g.buyUpgrade('generator.val');
  expect(g.gain).toBe(4n);
  put(g, 'inc', 1, 0); put(g, 'generator', 0, 0, E); put(g, 'generator', 2, 0, W);
  g.buyUpgrade('inc.val');
  expect(g.gain).toBe(8n); // 2 + 2 + (2 + 2)
  expect(g.buyUpgrade('inc.way')).toBe(0); // not at level 2
  g.ups['inc.val'] = 4; g.buyUpgrade('inc.way'); g.ups['inc.val'] = 1; g.solve();
  expect(g.gain).toBe(10n); // the other side joins in
  put(g, 'stacker', 1, 2); put(g, 'generator', 0, 2); g.buyUpgrade('stacker.val');
  expect(g.gain).toBe(16n);
});
test('levels never run out, are worth less each time, and come in bunches when cheap', () => {
  const g = Game.fresh(1), u = UPGRADES.find(x => x.id === 'generator.val')!;
  g.total = 10n ** 30n;
  expect(g.buyUpgrade(u.id)).toBe(0); // not for sale yet
  g.won = TRACK.length;
  g.total = add(u.price(0), u.price(1));
  expect([g.buyUpgrade(u.id), g.buyUpgrade(u.id), g.total]).toEqual([1, 1, 0n]);
  g.total = 10n ** 30n;
  const { levels, cost } = g.offer(u), lv = g.up(u.id);
  expect(levels).toBeGreaterThan(5);
  expect(gt(10n ** 27n * 2n, cost)).toBe(true); // hardly noticed
  expect(g.buyUpgrade(u.id)).toBe(levels);
  expect(g.up(u.id)).toBe(lv + levels);
  // Even a tower of tens can buy more, and pulses never reach zero seconds.
  g.total = tower(2, 100); for (let i = 0; i < 5; i++) expect(g.buyUpgrade(u.id)).toBeGreaterThan(0);
  g.ups.pulse = 1000; expect(g.interval).toBeGreaterThan(0.25);
  // Reduce cost waits for level 3, then 4, then 5. Each one takes off less than the one before.
  const h = Game.fresh(1); h.total = 10n ** 13n; h.won = TRACK.length; h.ups['generator.val'] = 6;
  expect([h.offer(UPGRADES.find(x => x.id === 'generator.cheap')!).levels, h.buyUpgrade('generator.cheap'), h.buyUpgrade('generator.cheap')]).toEqual([5, 5, 0]);
  const price20 = (l: number) => Number(piecePrice('stacker', 20, id => (id === 'stacker.cheap' ? l : 0)));
  for (let l = 1; l < 50; l++) { expect(price20(l)).toBeLessThan(price20(l - 1)); expect(price20(l) - price20(l + 1)).toBeLessThanOrEqual(price20(l - 1) - price20(l) + 1); }
  expect([piecePrice('generator', 0, () => 0), piecePrice('generator', 1, id => (id === 'generator.cheap' ? 99 : 0))]).toEqual([0n, 1n]);
});
test('big one-time upgrades', () => {
  const make = (t: NodeType, id: string, ...got: bigint[]) => { const r = NODES[t].make(got, x => Number(x === id)); return [r.val, r.trick]; };
  expect(make('adder', 'adder.twins', 4n, 4n)).toEqual([80n, 'twins']);
  expect(make('adder', 'adder.twins', 4n, 5n)).toEqual([9n, undefined]);
  expect(make('multiplier', 'multiplier.ten', 4n, 5n)).toEqual([200n, undefined]);
  expect(make('expander', 'expander.cube', 5n)).toEqual([125n, undefined]);
  expect(make('expo', 'expo.twice', 3n, 2n)).toEqual([81n, undefined]);
  expect(make('expo', 'expo.ten', 3n, 2n)).toEqual([900n, undefined]);
});
test('a Prime Engine has to be re-solved as numbers change', () => {
  const g = rich();
  const engine = put(g, 'prime', 0, 1); put(g, 'inc', -1, 1, N); put(g, 'generator', -1, 2, N);
  expect([g.gain, engine.trick]).toEqual([20n, 'prime']); // 1 + 1 = 2
  g.buyUpgrade('generator.val'); g.buyUpgrade('inc.val');
  expect([g.gain, engine.trick]).toEqual([4n, undefined]); // 2 + 2 = 4
});
test('an Exponentiator is out of reach of the three nearest rings of plants', () => {
  let all = 0;
  for (let d = 2; d <= 3; d++) all += d * plantPower(d, id => UPGRADES.find(u => u.id === id)!.max);
  expect(powerOf('expo')).toBeGreaterThan(all);
});
test('power upgrades do nothing without plants, and more for every plant working', () => {
  const g = rich(); put(g, 'expander', 6, 6);
  for (const u of UPGRADES) g.ups[u.id] = Math.min(u.max, 50);
  g.solve();
  expect([g.demand, g.supply]).toEqual([powerOf('expander'), 0]);

  const h = rich({ 'generator.val': 29, 'inc.val': 29 });
  around(h, [...h.nodes.values()].find(n => n.type === 'plant' && h.plantDistance(n) === 2)!, SPIRAL);
  const before = h.supply;
  h.ups['plants.power'] = 1; h.solve();
  expect(h.supply).toBe(before + 1);
});
test('a new ring is always worth more than upgrading the plants before it', () => {
  const none = () => 0, all = (id: string) => UPGRADES.find(u => u.id === id)!.max;
  for (let d = 3; d <= 8; d++) {
    let boost = 0;
    for (let i = 2; i < d; i++) boost += i * (plantPower(i, all) - plantPower(i, none));
    expect(d * plantPower(d, none)).toBeGreaterThan(boost);
    expect(gte(plantNeed(d, all), plantNeed(d - 1, none))).toBe(true); // still a step up
  }
});
test('any loop stops the factory until it is broken', () => {
  const g = rich(), exit = only(g, 'exit'), RING = [[5, 5, N], [6, 5, E], [6, 6, S], [5, 6, W]] as const;
  put(g, 'seven', exit.cx, exit.cy - 1); expect([g.running, g.gain]).toEqual([true, 7n]);
  const ring = RING.map(([x, y, r]) => put(g, 'inc', x, y, r));
  expect([g.loop, g.running, g.hole, g.short]).toEqual([true, false, false, false]);
  expect(ring.every(n => n.stuck && n.made === null)).toBe(true); expect(only(g, 'seven').stuck).toBe(false);
  const was = g.total; run(g, 30); expect([g.total === was, g.collectAway(1000)]).toEqual([true, 0n]);
  expect(fromText(toText(g)).game.loop).toBe(true);
  g.rotate(ring[0].id); expect([g.loop, g.running]).toEqual([false, true]);
});
test('a number joining a loop gives the same answer whatever was built first', () => {
  const RING = [[5, 5, N], [6, 5, E], [6, 6, S], [5, 6, W]] as const, results = [0, 1, 2, 3].map(k => {
    const g = rich({ 'inc.way': 1 });
    if (k % 2) put(g, 'generator', 5, 4, S);
    for (let i = 0; i < 4; i++) { const [x, y, r] = RING[(i + k) % 4]; put(g, 'inc', x, y, r); }
    if (!(k % 2)) put(g, 'generator', 5, 4, S);
    return [g.loop, g.running, RING.map(([x, y]) => g.nodeAt(x, y)!.made)];
  });
  for (const r of results) expect(r).toEqual([true, false, [null, null, null, null]]);
});
test('a loop makes nothing instead of hanging', () => {
  const g = rich();
  const loop = [[5, 5, N], [6, 5, E], [6, 6, S], [5, 6, W]].map(([x, y, r]) => put(g, 'inc', x, y, r));
  expect(loop.every(n => n.made === null && n.feeds[0] !== null)).toBe(true);
});
test('moving swaps, and the exit and plants never move', () => {
  const g = rich();
  const a = put(g, 'generator', 0, 1), b = put(g, 'inc', 5, 5), exit = only(g, 'exit'), plant = only(g, 'plant');
  expect(g.move(a.id, 5, 5)).toBe(true);
  expect([a.cx, a.cy, b.cx, b.cy]).toEqual([5, 5, 0, 1]);
  for (const f of [exit, plant]) {
    expect(g.move(a.id, f.cx, f.cy)).toBe(false);
    expect(g.move(f.id, 0, 0)).toBe(false);
    expect(g.rotate(f.id)).toBe(false);
    expect(g.remove(f.id)).toBe(false);
  }
  expect(g.move(a.id, 500, 5)).toBe(false);
});
test('removing refunds, and you can never get stuck', () => {
  const g = rich(); const before = g.total;
  const n = put(g, 'expo', 0, 0);
  expect(gt(before, g.total)).toBe(true);
  g.remove(n.id);
  expect(g.total).toBe(before);
  const poor = Game.fresh(); poor.remove(only(poor, 'generator').id);
  expect(poor.build('generator', 0, 0)).not.toBeNull();
});
test('pieces are won by what one pulse makes, and kept', () => {
  const g = Game.fresh(1); g.total = 10_000n;
  g.rotate(only(g, 'generator').id);
  expect(g.canSeeUpgrade('stacker.cheap')).toBe(false);
  g.ups['generator.val'] = 1; g.solve();
  run(g, 5.1);
  expect([g.best, g.isUnlocked('inc')]).toEqual([2n, false]); // plenty in the bank doesn't count
  g.ups['generator.val'] = 7; g.solve();
  expect(g.isUnlocked('inc')).toBe(false); // not until it pulses
  run(g, 5.1);
  expect([g.isUnlocked('inc'), g.isUnlocked('round')]).toEqual([true, false]); // one thing at a time
  run(g, 5.1);
  expect([g.isUnlocked('round'), g.isUnlocked('stacker')]).toEqual([true, false]);
  g.remove(only(g, 'generator').id); run(g, 5.1);
  expect(fromText(toText(g)).game.isUnlocked('round')).toBe(true);
  for (let i = 1; i < TRACK.length; i++) expect(gt(TRACK[i].at, TRACK[i - 1].at)).toBe(true);
  expect(TRACK.flatMap(w => w.piece ?? [])).toEqual(BASICS.slice(1).filter(t => t !== 'pass')); // won in the order of the shelf
});
/** The most that Generators and these pieces can make with only so much land, trying every way. Each side of the Exit gets its own line of pieces, and lines cannot share a square. */
function most(pieces: ('inc' | 'round' | 'stacker')[], lands: string[]) {
  const open = (x: number, y: number) => lands.includes(`${Math.floor(x / 3)},${Math.floor(y / 3)}`) && !(x === 1 && y === 1), turn = { inc: 3, round: 0, stacker: 1 };
  const lines = [0, 1, 2, 3].map(side => {
    const all: { on: string[]; made: bigint }[] = [{ on: [], made: 0n }];
    const back = (x: number, y: number, dir: number, on: string[], after: NodeType[]) => { // from the Exit towards the Generator
      if (!open(x, y) || on.includes(`${x},${y}`)) return;
      const here = [...on, `${x},${y}`];
      all.push({ on: here, made: after.reduceRight((v, t) => NODES[t].make([v], () => 0).val, NODES.generator.make([], () => 0).val) as bigint });
      for (const t of pieces) { const from = (dir + turn[t]) % 4; back(x - STEP[from][0], y - STEP[from][1], from, here, [...after, t]); }
    };
    back(1 - STEP[side][0], 1 - STEP[side][1], side, [], []);
    return all;
  });
  let top = 0n;
  const pick = (side: number, used: string[], sum: bigint) => { if (side === 4) { if (sum > top) top = sum; return; } for (const l of lines[side]) if (!l.on.some(s => used.includes(s))) pick(side + 1, [...used, ...l.on], sum + l.made); };
  pick(0, [], 0n);
  return top;
}
test('the first three goals are puzzles that the pieces so far can solve', () => {
  const at = (piece: string) => TRACK.find(w => w.piece === piece)!.at;
  expect(TRACK.slice(0, 3).map(w => [w.at, w.piece])).toEqual([[3n, 'inc'], [5n, 'round'], [20n, 'stacker']]);
  // Generators alone make 4 at most, so 5 needs an Incrementer. With Round Up the first land can make 17, in one spiral round the Exit, so 20 takes more land.
  expect([most([], ['0,0']), most(['inc'], ['0,0']), most(['inc', 'round'], ['0,0'])]).toEqual([4n, 8n, 17n]);
  expect([gte(4n, at('inc')), gte(4n, at('round')), gte(8n, at('round')), gte(17n, at('stacker'))]).toEqual([true, false, true, false]);
  const g = Game.fresh(1); g.remove(only(g, 'generator').id); g.total = 10_000n;
  const start = g.total, sides = [0, 1, 2, 3], from = (d: number, n: number) => [1 - n * STEP[d][0], 1 - n * STEP[d][1]] as const;
  for (const d of sides) g.build('generator', ...from(d, 1), d);
  expect(g.gain).toBe(4n);
  g.won = 1; for (const n of [...g.nodes.values()]) if (n.type === 'generator') g.remove(n.id);
  for (const d of sides) { g.build('inc', ...from(d, 1), (d + 3) % 4); const [x, y] = from(d, 1), b = (d + 3) % 4; g.build('generator', x - STEP[b][0], y - STEP[b][1], b); }
  expect(g.gain).toBe(8n);
  g.won = 2; for (const n of [...g.nodes.values()]) if (n.type !== 'exit') g.remove(n.id);
  for (const d of sides) { g.buyChunk(-STEP[d][0], -STEP[d][1]); g.build('round', ...from(d, 1), d); g.build('generator', ...from(d, 2), d); }
  expect(g.gain).toBe(20n);
  expect(sub(start, g.total)).toBe(333n); // land and all
});
test('what only makes stars faster goes on sale as stars are earned, spent or not, and piece upgrades come after the Stacker', () => {
  const g = Game.fresh(1), now = () => UPGRADES.filter(u => !u.boxed && g.canSeeUpgrade(u.id)).map(u => u.id);
  const at = (n: bigint) => { g.earned = n; return now(); };
  expect([at(20n), at(100n), at(300n), at(600n)].map(x => x.at(-1))).toEqual([undefined, 'pulse', 'away', 'away']); // no criticals before a chest has given them
  expect(g.award('chest')).toEqual({ upgrade: 'crit.chance' });
  expect([at(20n), at(600n)].map(x => x.join())).toEqual(['crit.chance', 'crit.chance,pulse,away,crit.bonus']);
  expect(at(1000n)).toEqual(['crit.chance', 'pulse', 'away', 'crit.bonus', 'land']);
  g.won = winsFor('stacker'); expect(now().length).toBe(5);
  expect(winsFor('inc.val')).toBe(winsFor('generator.val')); // both together
  for (const w of TRACK) if (w.upgrade) expect(winsFor(w.upgrade)).toBeGreaterThan(winsFor('stacker'));
  expect(winsFor('generator.val')).toBeLessThan(winsFor('adder'));
  // Spending doesn't take it back, and it is saved. Older factories that had hardly begun count the most they ever had.
  const h = Game.fresh(1); h.rotate(only(h, 'generator').id); run(h, 102); h.total = 0n;
  expect([h.earned, fromText(toText(h)).game.earned]).toEqual([20n, 20n]);
  const old = JSON.parse(toText(h)); delete old.earned; old.v = 21; old.peak = '150'; old.ups = { land: 1 };
  const back = fromText(JSON.stringify(old)).game; expect([back.earned, back.canSeeUpgrade('pulse'), back.canSeeUpgrade('away'), back.canSeeUpgrade('land')]).toEqual([150n, true, false, true]);
  old.won = 2; expect(fromText(JSON.stringify(old)).game.canSeeUpgrade('away')).toBe(true); // it was on sale already
});
test('Generators double, Incrementers go up by more each time, and can both be levelled up from the same moment', () => {
  const row = (t: 'generator' | 'inc') => [0, 1, 2, 3, 4, 5].map(l => value(t, id => (id === `${t}.val` ? l : 0)));
  expect([row('generator'), row('inc')]).toEqual([[1n, 2n, 4n, 8n, 16n, 32n], [1n, 2n, 4n, 7n, 11n, 16n]]);
  expect(labelOf('generator', id => (id === 'generator.val' ? 1e6 : 0)).length).toBeLessThan(20); // still fits however far it goes
  const g = Game.fresh(1), both = () => ['generator.val', 'inc.val'].map(id => g.canSeeUpgrade(id));
  g.won = winsFor('generator.val') - 1; expect(both()).toEqual([false, false]);
  g.won++; expect(both()).toEqual([true, true]);
});
test('clearing the floor gives back every piece and every star, and leaves the buildings', () => {
  const g = rich({ 'generator.val': 2 }); g.found.push('mirror');
  const total = g.total, mirrors = g.spare('mirror'), left = () => [...g.nodes.values()].map(n => n.type).sort(), before = left();
  put(g, 'generator', -2, 0); put(g, 'generator', -1, 0); put(g, 'inc', 0, 0); put(g, 'mirror', 0, 2);
  expect([gt(total, g.total), g.pieces.length, g.spare('mirror')]).toEqual([true, 4, mirrors - 1]);
  const paid = sub(total, g.total);
  expect(g.clear()).toEqual(paid);
  expect([g.total, g.pieces.length, g.spare('mirror'), g.gain, left()]).toEqual([total, 0, mirrors, 0n, before]);
  expect(g.priceOf('generator')).toBe(0n); // so nobody can get stuck with nothing
  expect(g.clear()).toBe(0n);
  expect(fromText(toText(g)).game.pieces.length).toBe(0);
});
test('Stackers run on the Power Plant next to the Exit, which early pieces can feed', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) expect([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => featureAt(seed, x, y)).sort()).toEqual(['chest', 'chest', null, 'plant'].sort());
  const g = Game.fresh(1); g.total = 10n ** 6n; g.won = winsFor('stacker');
  const [x, y] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => g.feature(a, b) === 'plant')!;
  put(g, 'stacker', 0, 0); expect([g.demand, g.supply, g.running]).toEqual([1, 0, false]);
  g.buyChunk(x, y); const plant = only(g, 'plant'); expect(g.plantDistance(plant)).toBe(1);
  // Two Generators, two Incrementers and two Round Ups, with nothing levelled up: 1 rounds up to 5, and 1 more makes 6, twice.
  const { cx, cy } = plant;
  put(g, 'round', cx, cy - 1, S); put(g, 'generator', cx + 1, cy - 1, W); // it doesn't turn corners, so this one does nothing
  expect(plant.power).toBe(0);
  g.remove(g.nodeAt(cx + 1, cy - 1)!.id); g.remove(g.nodeAt(cx, cy - 1)!.id);
  put(g, 'inc', cx, cy - 1, E); put(g, 'round', cx - 1, cy - 1, E); // 5 + 1
  put(g, 'inc', cx, cy + 1, W); put(g, 'round', cx + 1, cy + 1, W);
  const feed = (x: number, y: number, r: number) => { g.claim(Math.floor(x / 3), Math.floor(y / 3)); if (g.isFree(x, y)) put(g, 'generator', x, y, r); };
  feed(cx - 2, cy - 1, E); feed(cx + 2, cy + 1, W); g.solve();
  expect([plant.made, plant.power, g.supply, g.running]).toEqual([12n, 5, 5, true]);
});
test('a factory from when Stackers needed no power keeps every one it can run, and is paid for the rest', () => {
  const g = rich({ 'generator.val': 6 }), plant = [...g.nodes.values()].find(n => n.type === 'plant' && g.plantDistance(n) === 2)!; // makes 64: one Stacker is enough
  const spots = [[0, 0], [2, 0], [0, 2], [2, 2], [0, 4], [2, 4], [4, 0], [4, 2], [4, 4], [6, 0], [6, 2]] as const; for (const [x, y] of spots) put(g, 'stacker', x, y);
  put(g, 'stacker', plant.cx, plant.cy - 1, W); put(g, 'generator', plant.cx + 1, plant.cy - 1, W); // the newest Stacker is the one the plant needs
  expect([plant.made, plant.power, g.demand]).toEqual([128n, 5, 12]);
  const old = JSON.parse(toText(g)); old.v = 23;
  const worth = (x: Game) => [...x.nodes.values()].reduce((a, n) => add(a, n.spent), x.total), back = fromText(JSON.stringify(old)).game;
  expect([back.supply, back.demand, back.count('stacker'), back.running]).toEqual([5, 5, 5, true]);
  expect(worth(back)).toEqual(worth(g));
});
test('a Generator level doubles a whole line of Stackers', () => {
  const line = (l: number) => puzzleNumber('gsssss', id => (id === 'generator.val' ? l : 0));
  expect([line(0), line(1), line(6)]).toEqual([32n, 64n, 2048n]);
});
test('a Pass-Thru carries a number between exactly one way out and one way in, and jams otherwise', () => {
  const g = rich(), exit = only(g, 'exit'); // in the middle of the first land, at 1, 1
  expect(g.build('pass', 1, 0)).toBeNull(); // not before the chest
  g.ups.pass = 1;
  const p = put(g, 'pass', 1, 0, S); expect([p.jam, p.made, p.rot, g.rotate(p.id)]).toEqual([false, null, 0, false]); // only a way in so far
  const a = put(g, 'generator', 0, 0, E);
  expect([p.ins, p.outs, p.made, p.useful, a.useful, g.gain, g.demand]).toEqual([[W], [S], 1n, true, true, 1n, 0]); // round the corner
  const b = put(g, 'generator', 2, 0, W); expect([p.jam, p.made, g.gain]).toEqual([true, null, 0n]); // two ways out
  g.rotate(b.id); expect([p.jam, g.gain]).toEqual([false, 1n]); // turned away, it doesn't count
  g.remove(b.id); const c = put(g, 'round', 1, -1, N); expect([p.jam, g.gain]).toEqual([true, 0n]); // two ways in: the Exit and a Round Up
  g.remove(c.id); g.remove(a.id);
  // Several are one pipe
  const q = put(g, 'pass', 0, 0); put(g, 'generator', 0, -1, S);
  expect([q.outs, p.ins, g.gain]).toEqual([[E], [W], 1n]);
  const r = put(g, 'pass', 2, 0); expect([p.jam, q.jam, r.jam, g.gain]).toEqual([true, true, true, 0n]); // a fork jams all of it
  g.move(r.id, 6, 6); expect([p.jam, r.jam, g.gain]).toEqual([false, false, 1n]);
  const back = fromText(toText(g)).game; expect([back.gain, back.count('pass'), back.isUnlocked('pass')]).toEqual([1n, 3, true]);
  g.clear(); const ring = [[2, 2], [3, 2], [2, 3], [3, 3]].map(([x, y]) => put(g, 'pass', x, y)); expect(ring.map(n => n.jam)).toEqual([true, true, true, true]);
  g.clear(); put(g, 'inc', 6, 5); for (const [x, y] of [[6, 6], [5, 6], [5, 5]]) put(g, 'pass', x, y); expect([g.loop, g.running]).toEqual([true, false]); // back into itself
  expect(exit.made).toBe(0n);
});
test('older factories have criticals and the Pass-Thru if they got far enough for them', () => {
  const old = (lands: number, earned: string) => { const g = Game.fresh(1), c = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, y]) => g.feature(x, y) === 'chest').slice(0, lands).map(l => l.join()); return fromText(JSON.stringify({ ...JSON.parse(toText(g)), v: 24, earned, chunks: ['0,0', ...c], found: ['seven', 'copier'].slice(0, lands) })).game; };
  expect([old(0, '5'), old(0, '20'), old(1, '5'), old(2, '900')].map(g => [g.up('crit.chance'), g.isUnlocked('pass')])).toEqual([[0, false], [1, false], [1, false], [1, true]]);
  expect([old(1, '30').award('chest'), old(2, '900').award('chest')]).toEqual([{ piece: 'pass' }, { coins: 4 }]);
});
test('boxes that want a big number take anything that looks right, at every size', () => {
  // The reported box: the number on the floor and the number wanted both said 20.2No, but were 3.35Sp apart
  const g = Game.fresh(1), box = g.spawn('box', 4, 1), want = 20_200_000_000n * 10n ** 21n, off = 335n * 10n ** 22n;
  Object.assign(box, wanted(want)); expect([signOf(box), rangeText(box), opens(box, want - off), opens(box, want + off)]).toEqual(['20–21No', 'between 20 and 21No', true, true]);
  expect([opens(box, want * 95n / 100n), opens(box, want * 11n / 10n), wrongText(box, want / 2n), wrongText(box, want * 2n)]).toEqual([false, false, '9.9No more!', '19.4No too many']);
  // Small numbers are shown in full, so they stay exact
  expect([wanted(9999n), opens(wanted(9999n), 9998n), signOf(wanted(9999n))]).toEqual([{ want: 9999n, least: undefined, most: undefined }, false, '9,999']);
  expect([12_345n, 99_500n, 2_020_000n, 10n ** 40n * 5n].map(n => signOf(wanted(n)))).toEqual(['12–13K', '99–100K', '2–2.1M', '5–5.1×10⁴⁰']);
  // Whatever reads the same as an end of the range counts, and the number asked for always opens it
  let seen = 0;
  for (let zeros = 4; zeros < 400; zeros++) for (const lead of [1000n, 1009n, 2020n, 4999n, 9994n, 9999n]) {
    const n = num(lead * 10n ** BigInt(zeros - 3)), w = wanted(n);
    if (n === 1000n * 10n ** BigInt(zeros - 3) && zeros < 4) continue;
    expect(opens(w, n)).toBe(true); expect(opens(w, add(w.most!, 1n))).toBe(true); expect(opens(w, mul(n, 2n))).toBe(false); expect(opens(w, div(n, 2n))).toBe(false); seen++;
  }
  expect(seen).toBeGreaterThan(2000);
  const huge = pow10(5000); expect([opens(wanted(huge), huge), opens(wanted(huge), pow10(6000)), rangeText(wanted(huge)).startsWith('about ')]).toEqual([true, false, true]);
  // In a real factory: upgrades change the range, and the recipe still opens the box
  for (const l of [0, 5, 20, 52, 120]) for (const recipe of [...EASY, ...MEDIUM]) { const f = Game.fresh(2); f.ups = { 'generator.val': l, 'inc.val': l, 'stacker.val': l }; const b = f.spawn('box', 4, 1); b.recipe = recipe; f.solve(); expect(opens(b, puzzleNumber(recipe, f.up))).toBe(true); }
});
test('however big a jump, only one thing is won, and the next always takes more', () => {
  const g = Game.fresh(1), gen = only(g, 'generator');
  g.rotate(gen.id); g.ups['generator.val'] = 10; g.solve(); // 1024 a pulse
  run(g, 60);
  expect([g.won, g.goal, g.isUnlocked('round'), g.isUnlocked('stacker')]).toEqual([2, 1200n, true, false]);
  const back = fromText(toText(g)).game;
  expect([back.won, back.goal]).toEqual([2, 1200n]);
  g.ups['generator.val'] = 11; g.solve(); run(g, 60); // 2048
  expect([g.won, g.goal, g.isUnlocked('stacker'), g.isUnlocked('adder')]).toEqual([3, 2300n, true, false]);
  expect([goalFor(0, 0n), goalFor(1, 4n), goalFor(2, 8n), goalFor(3, 20n)]).toEqual([3n, 5n, 20n, 35n]); // steady play gets the usual goals
});
test('doing well early does not put the Stacker out of reach, in factories already saved too', () => {
  const g = Game.fresh(1); g.won = winsFor('stacker') - 1; g.best = 25n; g.total = 400n; g.goal = 37n;
  const back = fromText(toText(g)).game;
  expect([goalFor(back.won, 18n), goalFor(back.won, 25n), back.goal]).toEqual([20n, 27n, 27n]);
  back.best = 26n; expect(fromText(toText(back)).game.goal).toBe(27n); // and it doesn't creep up
});
test('factories from before upgrades were won keep every piece and upgrade they had', () => {
  const old = (best: string, ups = {}) => fromText(JSON.stringify({ v: 11, at: 1, owner: 'A', seed: 1, total: '1', peak: '900', biggest: '1', best, chunks: ['0,0'], ups, found: [], opened: 0, boxes: {}, nodes: [] })).game;
  const g = old('30');
  expect([g.isUnlocked('round'), g.isUnlocked('multiplier'), g.canSeeUpgrade('generator.val'), g.goal]).toEqual([true, false, true, 1300n]);
  const h = old('3', { 'stacker.val': 2 });
  expect([h.up('stacker.val'), h.canSeeUpgrade('stacker.val')]).toEqual([2, true]);
});
test('wished upgrades are remembered until bought', () => {
  const g = Game.fresh(1); g.wish.add('generator.val'); g.wish.add('pulse');
  expect([g.canBuy('pulse'), g.canBuy('adder.cheap'), g.canBuy('nonsense')]).toEqual([false, false, false]);
  g.total = g.earned = 210n;
  expect([g.canBuy('pulse'), g.canBuy('generator.val')]).toEqual([true, false]); // enough stars earned for one, the other not won yet
  g.won = winsFor('generator.val');
  expect([g.canBuy('pulse'), g.canBuy('generator.val')]).toEqual([true, true]);
  g.buyUpgrade('generator.val');
  expect([...fromText(toText(g)).game.wish]).toEqual(['pulse']);
  expect(g.canBuy('pulse')).toBe(false); // spent it
});
test('a saved factory that lost its nearest plant gets its powerful pieces refunded', () => {
  const g = fromText(JSON.stringify({ v: 6, at: 1, owner: 'A', seed: 1, total: '100', peak: '500', biggest: '200', chunks: ['0,0'], ups: {},
    nodes: [{ id: 1, type: 'generator', cx: 0, cy: 1, rot: 0, spent: '0' }, { id: 2, type: 'expander', cx: 2, cy: 2, rot: 0, spent: '40' }] })).game;
  expect([g.total, g.running, g.count('expander'), g.gain]).toEqual([140n, true, 0, 1n]);
});
test('version 5 saves keep their pieces', () => {
  const g = fromText(JSON.stringify({ v: 5, at: 1, owner: 'A', seed: 1, total: '100', peak: '500', biggest: '9', chunks: ['0,0'],
    ups: { 'constant.val': 2, stacker: 1, expander: 1 }, nodes: [{ id: 1, type: 'constant', cx: 0, cy: 1, rot: 0, spent: '0' }] })).game;
  expect([g.gain, g.best, g.isUnlocked('expander'), g.isUnlocked('expo')]).toEqual([4n, 9n, true, false]);
  expect(g.ups).toEqual({ 'generator.val': 2, 'crit.chance': 1 }); // it was on sale by then
});
test('a puzzle box opens only for exactly its number, then gives its prize and is gone', () => {
  const g = Game.fresh(1);
  let at: [number, number] = [0, 0];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) if (g.feature(x, y) === 'box' && distance(x, y) === 2) at = [x, y];
  g.claim(...at); g.solve();
  const box = only(g, 'box'); box.rule = undefined; box.recipe = 'gi'; g.solve();
  g.total = 100n;
  put(g, 'generator', box.cx, box.cy - 1, S);
  expect([box.want, box.made, g.move(box.id, box.cx + 1, box.cy), g.remove(box.id), g.rotate(box.id)]).toEqual([2n, 1n, false, false, false]);
  run(g, 60);
  expect([g.count('box'), g.gain, g.best]).toEqual([1, 0n, 0n]); // waiting doesn't help, and it isn't earned
  expect(g.events.filter(e => e.kind === 'wrong').length).toBe(1); // it only complains once
  put(g, 'generator', box.cx - 1, box.cy, E); put(g, 'generator', box.cx + 1, box.cy, W);
  run(g, 60);
  expect([box.made, g.count('box')]).toEqual([3n, 1]); // too much is wrong as well
  g.remove(g.nodeAt(box.cx + 1, box.cy)!.id);
  const again = fromText(toText(g)).game;
  expect(only(again, 'box').rule).toBe('prime'); // still shut
  run(g, 6);
  expect([g.count('box'), g.opened, g.isFree(box.cx, box.cy)]).toEqual([0, 1, true]);
  const e = g.events.find(x => x.kind === 'open')!;
  expect(e.kind === 'open' && 'upgrade' in e.prize && g.up(e.prize.upgrade)).toBe(1);
  const shut = fromText(toText(g)).game;
  expect([shut.count('box'), shut.opened, shut.ups, shut.found]).toEqual([0, 1, g.ups, g.found]); // it stays gone
});
const WAYS = { 'generator.way': 3, 'inc.way': 1, 'adder.way': 1, 'multiplier.way': 1, 'expander.way': 1 };
const LEVELS = { 'generator.val': 13, 'inc.val': 11, 'stacker.val': 9, 'round.val': 4 };
/** Can this be laid out on a box's own land plus one neighbour (or one on each side), whose middle may hold a building? */
function fits(recipe: string, ups: Record<string, number>, both = false) {
  const g = new Game(1);
  for (const n of [...g.nodes.values()]) g.nodes.delete(n.id);
  g.ups = { ...ups };
  const box = g.spawn('box', 1, 1);
  g.solve();
  return !!layout(g, box, recipe, (x, y) => x >= (both ? -3 : 0) && x < 6 && y >= 0 && y < 3 && !(y === 1 && (x + 3) % 3 === 1), 100000);
}
test('every exact puzzle fits on its own land plus one neighbour, whatever has been upgraded', () => {
  const all = { ...WAYS, ...LEVELS, 'adder.twins': 1, 'multiplier.ten': 1, 'expander.cube': 1 };
  expect([...EASY, ...MEDIUM].filter(r => ![{}, LEVELS, WAYS, all].every(ups => fits(r, ups)))).toEqual([]);
});
test('boxes that want a kind of number can always be opened, whatever level pieces are', () => {
  const stuck = new Set<string>();
  for (const [name, ways] of [['plain', {}], ['every way', WAYS]] as const) {
    const pool = POOL.filter(r => fits(r, ways, true) && fits(r, { ...ways, ...LEVELS }, true));
    for (const round of [0, 1, 2, 3, 5]) for (let gen = 1; gen <= 15; gen++) for (let inc = 1; inc <= 15; inc++) for (let st = 2; st <= 10; st++) {
      const ups: Record<string, number> = { ...ways, 'generator.val': gen - 1, 'inc.val': inc - 1, 'stacker.val': st - 2, 'round.val': round }, up = (id: string) => ups[id] ?? 0;
      const made = pool.map(r => puzzleNumber(r, up));
      for (const rule of ['prime', 'square', 'triangle'] as Rule[]) {
        if (rule === 'prime' && primeBlock(up)) { if (made.some(isPrime)) stuck.add(`wrongly blocked ${gen} ${inc} ${st} ${round}`); continue; }
        if (!made.some(RULES[rule].ok)) stuck.add(`${name}: ${rule} ${gen} ${inc} ${st} ${round}`);
      }
    }
  }
  expect([...stuck]).toEqual([]);
}, 30_000);
test('the first puzzle is always Prime, and there are only six', () => {
  for (const seed of [1, 2, 3]) {
    const g = new Game(seed);
    let first: string | undefined;
    for (let d = 1; d <= 7; d++) for (let x = -d; x <= d; x++) for (const y of new Set([d - Math.abs(x), Math.abs(x) - d])) { g.claim(x, y); if (!first && g.count('box')) first = only(g, 'box').rule; }
    expect([first, g.count('box')]).toEqual(['prime', BOX_COUNT]);
    expect(new Set([...g.nodes.values()].filter(n => n.type === 'box').map(n => n.puzzle)).size).toBe(BOX_COUNT);
  }
});
test('a rule box takes any number of its kind', () => {
  const ok = (r: Rule, ...n: number[]) => n.map(x => RULES[r].ok(BigInt(x)));
  expect(ok('prime', 0, 1, 2, 9, 13)).toEqual([false, false, true, false, true]);
  expect(ok('square', 0, 4, 16, 24, 144)).toEqual([false, true, true, false, true]);
  expect(ok('triangle', 6, 10, 15, 16, 5050)).toEqual([false, true, true, false, true]);
});
test('chests and boxes hold every object that is not in the Shop, exactly as many as can be used', () => {
  for (const seed of [1, 2, 3]) {
    const ups: Record<string, number> = {};
    const found: Special[] = [], order: string[] = [];
    let boxes = 0;
    let purses = 0;
    const take = (id: string) => { if (id === 'coins') purses++; else if ((SPECIALS as string[]).includes(id)) found.push(...Array<Special>(packOf(id as Special)).fill(id as Special)); else ups[id] = (ups[id] ?? 0) + 1; };
    for (let i = 0; i < BOX_COUNT; i++) { const id = nextPrize('box', seed, u => ups[u] ?? 0, []); expect(SPECIALS).not.toContain(id); take(id); boxes++; }
    for (let i = 0; i < 40; i++) { const id = nextPrize('chest', seed, u => ups[u] ?? 0, found, purses); take(id); order.push(id); }
    expect(order.slice(0, CHEST_PRIZES.length)).toEqual(CHEST_PRIZES); // the same in every factory
    expect([order.lastIndexOf('seven'), order.indexOf('copier')]).toEqual([3, 5]); // late enough to learn without them
    expect(new Set(order.slice(0, 12).filter(x => (SPECIALS as string[]).includes(x))).size).toBe(SPECIALS.length); // every kind within twelve chests
    expect(ups).toEqual(Object.fromEntries([['crit.chance', 1], ['pass', 1], ...THINGS.filter(u => !u.coins && !u.secret).map(u => [u.id, u.max] as const)]));
    expect(boxes).toBe(6); expect(order.slice(CHEST_PRIZES.length)).toContain('coins'); // and they keep coming
  }
});
test('version 9 factories keep shut boxes, and get chests that moved onto their land', () => {
  const g = new Game(1), chunks = ['0,0'], shut: string[] = [];
  let now = 0;
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) if (distance(x, y) === 2) { const i = spot(1, x, y); chunks.push(`${x},${y}`); if (i === 2 || i === 3) shut.push(`${x},${y}`); if (g.feature(x, y) === 'chest' && i !== 4) now++; }
  const back = fromText(JSON.stringify({ v: 9, at: 1, owner: 'A', seed: 1, total: '1', peak: '1', biggest: '1', chunks, ups: {}, found: ['seven'], opened: 0, boxes: shut, nodes: [] })).game;
  expect([now, back.found.length + back.purses + Object.values(back.ups).reduce((a, b) => a + b, 0), back.count('box'), only(back, 'box').rule]).toEqual([2, 3, 1, 'prime']);
  const again = fromText(toText(back)).game;
  expect([again.found, again.ups, again.count('box'), only(again, 'box').rule]).toEqual([back.found, back.ups, 1, 'prime']); // only once
});
test('chests opened before boxes existed keep their pieces', () => {
  const g = Game.fresh(1), far: string[] = ['0,0'];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) if (['box', 'chest'].includes(g.feature(x, y)!)) far.push(`${x},${y}`);
  const back = fromText(JSON.stringify({ v: 7, at: 1, owner: 'A', seed: 1, total: '1', peak: '1', biggest: '1', chunks: far, ups: { 'adder.way': 1 }, nodes: [] })).game;
  const prizes = back.found.length + back.purses + Object.values(back.ups).reduce((x, y) => x + y, 0) - 1; // one for each land, besides the upgrade it had
  expect([prizes, back.count('box'), back.up('adder.way')]).toEqual([far.length, 0, 1]); // one more, because one was a pair
});
test('land must touch what you own', () => {
  const g = Game.fresh(1); g.total = 1000n;
  expect(g.buyChunk(2, 0)).toBe(false);
  expect(g.build('generator', 3, 0)).toBeNull();
  expect(g.buyChunk(1, 0)).not.toBe(false);
  expect(g.total).toBe(980n);
  expect(g.build('generator', 3, 0)).not.toBeNull();
});
test('the tree is sound', () => {
  const ids = UPGRADES.map(u => u.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const u of UPGRADES) {
    if (u.boxed) continue;
    if (u.level) for (let l = 1; l < Math.min(u.max, 20); l++) expect(u.level(l)).toBeGreaterThan(u.level(l - 1));
    for (let l = u.from === u.id ? 2 : 1; l < Math.min(u.max, 3000); l++) expect(gt(u.price(l), u.price(l - 1))).toBe(true);
  }
});
test('time away pays 1% of the pulses missed, and Night shift brings that towards 100%', () => {
  const g = Game.fresh(); g.rotate(only(g, 'generator').id);
  expect([g.collectAway(502), g.collectAway(52)]).toEqual([1n, 0n]); // 100 pulses, then 10
  const paid = (l: number, bear = 0) => { g.ups = { away: l, 'away.bear': bear }; return Number(g.collectAway(5000)); }; // 1000 pulses
  expect([0, 1, 5, 10, 40].map(l => paid(l))).toEqual([10, 100, 340, 505, 802]);
  expect([paid(0, 1), paid(10, 1)]).toEqual([20, 1010]); // the bear still doubles it
  for (let l = 0; l < 300; l++) expect(awayShare(() => l + 1)).toBeGreaterThan(awayShare(() => l));
  expect(awayShare(() => 1e6)).toBeLessThanOrEqual(1);
  expect(g.collectAway(-5)).toBe(0n);
});
test('save round trip', () => {
  const g = rich(); g.owner = 'Test';
  const x = put(g, 'inc', 0, 0); put(g, 'generator', 0, 1, E); put(g, 'prime', 5, 6, W); g.remove(x.id);
  const back = fromText(toText(g, 5)).game;
  const bare = (t: Game) => { const s = JSON.parse(toText(t, 5)); for (const n of s.nodes) delete n.id; return s; };
  expect(bare(back)).toEqual(bare(g));
  expect([back.gain, back.count('exit'), back.count('plant')]).toEqual([1n, 1, g.count('plant')]);
  expect(() => fromText('{"v":99}')).toThrow();
});
test('saves from every older version keep land and money, and refund pieces', () => {
  for (const v of [1, 2, 3, 4]) {
    const g = fromText(JSON.stringify({
      v, at: 1, owner: 'A', total: '100', peak: '500', biggest: '9', chunks: ['0,0', '1,0'], ups: { half: 1, limit: 3, pulse: 2 },
      nodes: [{ id: 1, type: 'maker', spent: '30' }, { id: 2, type: 'exit', spent: '0' }],
    })).game;
    expect(g.total).toBe(130n);
    expect(g.chunks.has('1,0')).toBe(true);
    expect(g.ups).toEqual({ pulse: 2, 'crit.chance': 1 });
    expect([g.count('exit'), g.count('generator')]).toEqual([1, 1]);
  }
});
test('one Exponentiator passes a million digits, and another on top adds a whole new ten', () => {
  const g = rich({ 'generator.val': 4, 'round.val': 16 }); // Generators make 16, Round Up goes to a million
  put(g, 'expo', 1, 0); put(g, 'generator', 0, 0, E);
  put(g, 'round', 1, -1, S); put(g, 'generator', 1, -2, S);
  expect(g.gain).toEqual(pow(16n, 10n ** 6n));
  expect([g.demand, g.running]).toEqual([100, false]);
  // Slide the whole tower up one square and put a second Exponentiator underneath.
  for (let y = -2; y <= 0; y++) g.move(g.nodeAt(1, y)!.id, 1, y - 1);
  g.move(g.nodeAt(0, 0)!.id, 0, -1);
  put(g, 'expo', 1, 0); put(g, 'generator', 0, 0, E);
  expect(fmt(g.gain)).toBe('10^10^(1.2 million)');
  // It can be banked, spent and saved.
  g.demand = 0; g.running = true; run(g, 5.1);
  expect(g.total).toEqual(g.gain);
  expect(g.collectAway(100)).toBeInstanceOf(Big);
  const back = fromText(toText(g)).game;
  expect([back.total, back.biggest, back.gain]).toEqual([g.total, g.biggest, g.gain]);
  const before = g.total; put(g, 'expo', 6, 6);
  expect(g.total).toEqual(before); // far too big to notice the price
});
test('every ring can be reached: outposts pay, and land is affordable with the power so far', () => {
  const none = () => 0, zeros = (n: Num) => (n instanceof Big ? (n.tens === 1 ? n.top : Infinity) : n.toString().length - 1);
  // About twelve squares of free pieces make 12 zeros, and each Expander doubles them.
  const expanders = (z: number) => Math.max(0, Math.ceil(Math.log2(z / 12.5)));
  const cost = (n: Num) => (zeros(n) < Infinity ? 10 * expanders(zeros(n)) : 100 * ((n as Big).tens - 1) + 10 * expanders((n as Big).top));
  let spare = 0;
  for (let d = 1; d <= 40; d++) {
    if (d > 1) expect(cost(landPrice(d, d * 4))).toBeLessThanOrEqual(spare);
    expect(plantPower(d, none)).toBeGreaterThan(cost(plantNeed(d, none)));
    spare += d * (plantPower(d, none) - cost(plantNeed(d, none)));
    if (d > 1) expect(gt(landPrice(d, 0), landPrice(d - 1, 0))).toBe(true);
  }
});
test('pieces know whether their number gets anywhere', () => {
  const g = rich(), exit = only(g, 'exit'), { cx: x, cy: y } = exit, use = () => [gen, st, add, lone, extra].map(n => n.useful);
  const gen = put(g, 'generator', x - 2, y), st = put(g, 'round', x - 1, y); // into the Exit
  const add = put(g, 'adder', x, y - 1), lone = put(g, 'generator', x - 1, y - 1), extra = put(g, 'generator', x + 1, y - 2, S);
  expect(use()).toEqual([true, true, false, false, false]); // the Adder has only one number, so it passes nothing on
  g.rotate(extra.id); g.move(extra.id, x + 1, y - 1); // facing west, into the Adder's other side
  expect([extra.rot, ...use()]).toEqual([W, true, true, true, true, true]);
  g.remove(st.id);
  expect(gen.useful).toBe(false);
});
test('a Splitter\'s two copies can turn round and meet in an Adder, in six squares', () => {
  const g = rich({ 'generator.val': 2 }), exit = only(g, 'exit'), x = exit.cx - 3, y = exit.cy;
  put(g, 'generator', x - 1, y); put(g, 'splitter', x, y);
  put(g, 'inc', x, y - 1, N); put(g, 'inc', x + 1, y - 1); // right, then right again
  put(g, 'stacker', x, y + 1, S); put(g, 'stacker', x + 1, y + 1); // left, then left again
  put(g, 'adder', x + 1, y, N); put(g, 'round', x + 2, y);
  expect(g.nodeAt(x + 1, y)!.made).toBe(22n); // (4 + 1 + 1) + (4 × 2 × 2)
  expect(g.gain).toBe(25n);
});
test('a factory from when Stackers went straight on keeps its pieces, and is never left stuck without power', () => {
  const g = fromText(JSON.stringify({ v: 10, at: 1, owner: 'A', seed: 1, total: '100', peak: '500', biggest: '200', best: '200', chunks: ['0,0'], ups: {}, found: [], opened: 0, boxes: {},
    nodes: [{ id: 1, type: 'stacker', cx: 0, cy: 1, rot: 0, spent: '10' }, { id: 2, type: 'expander', cx: 2, cy: 2, rot: 0, spent: '40' }] })).game;
  expect([g.count('stacker'), g.count('expander'), g.total, g.running, g.isUnlocked('round'), g.isUnlocked('splitter')]).toEqual([0, 0, 150n, true, true, true]); // there is nothing to run even a Stacker on
});

test('a factory from when Expanders needed less power keeps as many as it can run', () => {
  const g = rich({ 'generator.val': 29, 'inc.val': 29 });
  for (const plant of [...g.nodes.values()].filter(n => n.type === 'plant' && g.plantDistance(n) === 2)) around(g, plant, SPIRAL);
  const spots = [[0, 0], [2, 0], [0, 2]]; for (const [x, y] of spots) put(g, 'expander', x, y);
  const old = JSON.parse(toText(g)); old.v = 13;
  const back = fromText(JSON.stringify(old)).game;
  expect([back.working, back.supply, back.count('expander'), back.running]).toEqual([2, 10, 1, true]);
});
test('achievements are sound, and normal play to a googol earns 20 to 30 percent of them', () => {
  expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length);
  for (const a of ACHIEVEMENTS) { expect([a.ok, a.num, a.count].filter(Boolean).length, a.id).toBe(1); expect(a.coins).toBeGreaterThan(0); if (a.count) expect(a.to).toBeGreaterThan(0); }
  const shares = [1, 2, 3, 5].flatMap(s => [play(s, 15, 60), play(s, 45, 15)]).map(p => p.g.got.size / ACHIEVEMENTS.length), mean = shares.reduce((a, b) => a + b) / shares.length;
  console.log('share of achievements:', shares.map(x => `${Math.round(100 * x)}%`).join(' '));
  expect(mean).toBeGreaterThan(0.2); expect(mean).toBeLessThan(0.3);
}, 30_000);
test('number hunting takes the right numbers', () => {
  const ok = (id: string, ...n: (number | bigint)[]) => n.map(x => ACHIEVEMENTS.find(a => a.id === id)!.num!(BigInt(x), String(x)));
  expect(ok('prime3', 997, 1009, 1011)).toEqual([false, true, false]);
  expect(ok('square', 1024, 1089, 1090)).toEqual([false, true, false]);
  expect(ok('cube', 1000, 1331, 1332, 10n ** 99n)).toEqual([false, true, false, true]);
  expect(ok('triangle', 1035, 1036)).toEqual([true, false]);
  expect(ok('two', 512, 1024, 1536)).toEqual([false, true, false]);
  expect(ok('three', 729, 2187, 2188)).toEqual([false, true, false]);
  expect(ok('fib', 987, 1597, 1598)).toEqual([false, true, false]);
  expect(ok('fact', 720, 5040, 5041)).toEqual([false, true, false]);
  expect(ok('perfect', 496, 8128, 8129)).toEqual([true, true, false]);
  expect(ok('zeros', 1000, 10000, 10100, 100000)).toEqual([false, true, false, true]);
  expect(ok('exact', 10n ** 100n, 10n ** 100n + 1n)).toEqual([true, false]);
  expect(ok('pal', 1221, 12321, 12345)).toEqual([false, true, false]);
  expect(ok('rep3', 11, 111, 7777, 7778)).toEqual([false, true, true, false]);
  expect(ok('rep6', 99999, 999999)).toEqual([false, true]);
  expect(ok('up3', 12, 123, 4567, 135)).toEqual([false, true, true, false]);
  expect(ok('up5', 1234, 12345)).toEqual([false, true]);
  expect(ok('down', 321, 9876, 312)).toEqual([true, true, false]);
  expect(ok('all10', 1234567890, 1234567891, 123456789)).toEqual([true, false, false]);
  expect(ok('even', 246824, 246820, 24682)).toEqual([true, false, false]);
  expect(ok('odd', 135791, 135792)).toEqual([true, false]);
  expect(ok('sum', 199999999999n, 9999999999n)).toEqual([true, false]);
});
test('tricks are noticed on the floor', () => {
  const g = rich(), exit = only(g, 'exit'), has = (id: string) => { g.check(); return g.got.has(id); };
  expect(has('loop')).toBe(false);
  for (const [x, y, r] of [[5, 5, N], [6, 5, E], [6, 6, S], [5, 6, W]]) put(g, 'inc', x, y, r);
  expect(has('loop')).toBe(true);
  const h = rich({ 'generator.val': 2 }), x = exit.cx - 3, y = exit.cy;
  put(h, 'generator', x - 1, y); put(h, 'splitter', x, y); put(h, 'inc', x, y - 1, N); put(h, 'inc', x + 1, y - 1);
  put(h, 'stacker', x, y + 1, S); put(h, 'stacker', x + 1, y + 1); put(h, 'adder', x + 1, y, N);
  h.check(); expect(h.got.has('split')).toBe(false); // it goes nowhere yet
  put(h, 'round', x + 2, y);
  h.check(); expect(h.got.has('split')).toBe(true);
  put(h, 'expander', 6, 6); h.check();
  expect([h.running, h.got.has('dark')]).toEqual([false, true]);
});
/** Four Entanglers in empty corners of the land, with whatever is wanted going into each. */
const tangled = (g: Game, ...ins: (NodeType | null)[]) => { g.found.push('entangler', 'entangler', 'entangler'); return ins.map((t, i) => { const e = put(g, 'entangler', -6 + 4 * i, -6); if (t) put(g, t, -7 + 4 * i, -6); return e; }); };
test('every Entangler makes the sum of what goes into all of them', () => {
  const g = rich(), [a, b, c] = tangled(g, null, null, null);
  expect([a.made, b.made]).toEqual([null, null]);
  put(g, 'seven', -7, -6);
  expect([a.made, b.made, c.made]).toEqual([7n, 7n, 7n]); // one number comes out everywhere, near or far
  put(g, 'generator', -3, -6);
  expect([a.made, b.made, c.made, c.got]).toEqual([8n, 8n, 8n, [null]]);
  g.ups['generator.val'] = 4; g.solve(); expect([a.made, c.made]).toEqual([23n, 23n]);
  g.ups.hole = 1; g.solve(); expect([a.made, b.made, c.made]).toEqual([112n, 112n, 112n]); // the one with nothing going in is left out
  g.remove(b.id); expect([a.made, c.made]).toEqual([7n, 7n]);
});
test('feeding an Entangler into an Entangler makes a black hole, which stops everything until it is fixed', () => {
  const g = rich(), exit = only(g, 'exit'); g.found.push('entangler', 'seven', 'seven');
  put(g, 'seven', exit.cx, exit.cy - 1); expect([g.running, g.gain]).toEqual([true, 7n]);
  const src = put(g, 'seven', -7, -6), a = put(g, 'entangler', -6, -6), far = put(g, 'entangler', 5, 5);
  expect([g.hole, g.up('hole'), a.made, far.made]).toEqual([false, 0, 7n, 7n]);
  put(g, 'round', -5, -6); g.move(far.id, -4, -6); // by way of another piece
  expect([g.hole, g.running, g.up('hole'), a.made, far.made]).toEqual([true, false, 1, null, null]);
  expect([a, far, src].map(n => n.stuck)).toEqual([true, true, false]);
  expect(g.events.filter(e => e.kind === 'hole').length).toBe(1);
  const was = g.total; run(g, 30); expect([g.total === was, g.collectAway(1000)]).toEqual([true, 0n]);
  const back = fromText(toText(g)).game; expect([back.hole, back.up('hole'), back.events.length]).toEqual([true, 1, 0]);
  g.rotate(far.id); expect([g.hole, g.running, a.made]).toEqual([false, true, 7n]);
  for (let i = 0; i < 3; i++) g.rotate(far.id);
  expect([g.hole, g.up('hole'), g.events.filter(e => e.kind === 'hole').length]).toEqual([true, 1, 1]); // only one to keep
  g.remove(far.id); expect(g.running).toBe(true);
  const two = put(g, 'entangler', 5, 5); put(g, 'seven', 4, 5); expect([a.made, two.made]).toEqual([49n, 49n]); // and now they multiply
});
test('an Entangler that feeds itself is a black hole too', () => {
  const g = rich(); put(g, 'entangler', 5, 5);
  for (const [t, x, y, r] of [['inc', 6, 5, E], ['inc', 6, 6, S], ['round', 5, 6, W], ['inc', 4, 6, W]] as const) put(g, t, x, y, r);
  expect(g.hole).toBe(false); put(g, 'inc', 4, 5, N); expect(g.hole).toBe(true);
});
test('a Supercharger halves its number and doubles the power of a plant it feeds', () => {
  expect([makes('charger', 10)[0], makes('charger', 7)[0], makes('charger', 1)[0]]).toEqual([5, 3, 0]);
  const g = rich(), plant = [...g.nodes.values()].filter(n => n.type === 'plant').sort((a, b) => g.plantDistance(a) - g.plantDistance(b))[0], d = g.plantDistance(plant), base = plantPower(d, g.up), need = Number(plantNeed(d, g.up));
  g.found.push('charger', 'seven');
  const c = put(g, 'charger', plant.cx, plant.cy - 1, S);
  expect([plant.boost, plant.power]).toEqual([false, 0]); // nothing arrives yet
  put(g, 'generator', plant.cx, plant.cy - 2, S);
  let enough = 0; while (2 ** enough < 2 * need) enough++;
  const make = (level: number) => { g.ups['generator.val'] = level; g.solve(); return [plant.boost, plant.power, g.supply]; };
  expect(make(enough - 1)).toEqual([true, 0, 0]); // too little, once it is halved
  expect(make(enough)).toEqual([true, base * 2, base * 2]);
  put(g, 'charger', plant.cx - 1, plant.cy, E); put(g, 'generator', plant.cx - 2, plant.cy, E);
  expect(g.supply).toBe(base * 2); // a second one doesn't double it again
  g.remove(g.nodeAt(plant.cx - 1, plant.cy)!.id); g.rotate(c.id); expect([plant.boost, plant.power]).toEqual([false, 0]);
  g.remove(c.id); put(g, 'round', plant.cx, plant.cy - 1, S); expect([plant.boost, plant.power]).toEqual([false, base]); // the ordinary way
});
test('everything behind an Entangler counts as working', () => {
  const g = rich(), exit = only(g, 'exit'); g.found.push('entangler');
  const far = put(g, 'entangler', -6, -6), src = put(g, 'seven', -7, -6);
  expect([far.useful, src.useful, g.gain]).toEqual([false, false, 0n]);
  const near = put(g, 'entangler', exit.cx - 1, exit.cy);
  expect([near.useful, far.useful, src.useful, g.gain]).toEqual([true, true, true, 7n]);
});
test('Entanglers come two at a time, from chests and the Shop', () => {
  const first = { 'crit.chance': 1, pass: 1 } as Record<string, number>, up = (id: string) => first[id] ?? 0, found: Special[] = ['seven', 'mirror', 'copier'];
  expect(nextPrize('chest', 1, up, found, 1)).toBe('entangler');
  expect(nextPrize('chest', 1, up, [...found, 'entangler', 'entangler'], 1)).toBe('square');
  const g = Game.fresh(3); g.found = [...found]; g.ups = { ...first }; g.purses = 1; g.got = new Set(ACHIEVEMENTS.map(a => a.id));
  expect([g.shop('entangler'), g.canShop('mirror')]).toEqual([false, true]); // not for sale before a chest has held some
  expect(g.award('chest')).toEqual({ special: 'entangler' });
  expect([g.spare('entangler'), g.found]).toEqual([2, [...found, 'entangler', 'entangler']]);
  // Whoever found them earlier, when they were in the second chest, gets everything else in order
  expect(nextPrize('chest', 1, up, ['seven', 'entangler', 'entangler'], 1)).toBe('mirror');
  expect(nextPrize('chest', 1, up, ['seven', 'entangler', 'entangler', 'mirror', 'copier', 'square'], 1)).toBe('adder.way');
  expect([g.shopPrice('entangler'), g.shop('entangler'), g.spare('entangler'), g.shopPrice('entangler')]).toEqual([8, true, 4, 16]);
  const a = put(g, 'entangler', 0, 0); put(g, 'entangler', 2, 2);
  const back = fromText(toText(g)).game; expect([back.spare('entangler'), back.count('entangler'), back.nodes.get(a.id)!.type]).toEqual([2, 2, 'entangler']);
});
test('coins come from achievements, buy special pieces, and never come back', () => {
  const g = Game.fresh(3);
  expect([g.coins, g.shop('seven')]).toEqual([0, false]);
  g.got = new Set(['ngoogol', 'n10']); // 3 + 1
  expect([g.coins, g.shop('seven'), g.coins]).toEqual([4, false, 4]); // only once a chest has held one
  g.found = ['seven']; g.ups = { 'crit.chance': 1 }; // the first level is a present, not a buy
  expect([g.shop('seven'), g.coins, g.spare('seven')]).toEqual([true, 1, 2]); // and one back for the first buy
  expect([g.got.has('shop'), g.shopPrice('seven'), g.shop('seven')]).toEqual([true, 8, false]);
  const n = put(g, 'seven', 0, 0);
  g.remove(n.id);
  expect([g.coins, g.spare('seven')]).toEqual([1, 2]);
  const back = fromText(toText(g)).game;
  expect([back.coins, back.bought, [...back.got].sort(), back.stats]).toEqual([1, ['seven'], [...g.got].sort(), g.stats]);
  g.total = 10n ** 9n; g.buyChunk(...g.frontier().find(c => g.feature(...c) === 'chest')!);
  expect([g.found, g.isUnlocked('pass')]).toEqual([['seven'], true]); // the Shop never changes what chests hold
});
test('chests and boxes give coins, and saves keep them', () => {
  const g = Game.fresh(3); g.found = ['seven', 'copier']; g.ups = { 'crit.chance': 1, pass: 1 };
  expect([g.award('chest'), g.coins, g.purses]).toEqual([{ coins: 4 }, 4, 1]);
  expect(g.award('chest')).toEqual({ special: 'mirror' });
  const box = g.award('box'); expect('upgrade' in box && [g.up(box.upgrade), box.coins, g.coins]).toEqual([1, 3, 7]);
  const text = toText(g), back = fromText(text).game; expect([back.coins, back.purses, back.award('chest')]).toEqual([7, 1, { special: 'entangler' }]);
  const old = JSON.parse(text); delete old.treasure; delete old.purses; old.opened = 2;
  expect(fromText(JSON.stringify(old)).game.coins).toBe(6); // boxes opened before they held coins pay now
});
test('achievements that were made harder stay earned in older saves', () => {
  const g = Game.fresh(3);
  g.got = new Set(['n10', 'ngoogol']);
  const s = toText(g).replace('"n10"', '"n10","land12","chest8","far4"');
  expect(s).toContain('land12');
  const back = fromText(s).game;
  expect([...back.got].sort()).toEqual(['chest10', 'far5', 'land45', 'n10', 'ngoogol']);
  expect(back.coins).toBeGreaterThan(g.coins);
});
test('a Lucky Seven feeds all four sides, and mirroring needs no power', () => {
  const g = rich(), seven = put(g, 'seven', 6, 6);
  for (const [x, y, r] of [[7, 6, E], [6, 7, S], [5, 6, W], [6, 5, N]]) put(g, 'stacker', x, y, r);
  expect([...g.nodes.values()].filter(n => n.type === 'stacker').map(n => n.made)).toEqual([14n, 14n, 14n, 14n]);
  expect([seven.made, powerOf('mirror')]).toEqual([7n, 0]);
});
test('a critical fires extra pulses in a quick row', () => {
  const at = (chance: number, bonus = 0) => (id: string) => ({ 'crit.chance': chance, 'crit.bonus': bonus })[id] ?? 0;
  expect([critChance(at(0)), critPulses(at(0)), critPulses(at(0, 5))]).toEqual([0, 2, 7]);
  expect(critChance(at(1))).toBeCloseTo(0.05);
  for (let l = 1; l < 200; l++) { expect(critChance(at(l + 1))).toBeGreaterThan(critChance(at(l))); expect(critChance(at(l + 1)) - critChance(at(l))).toBeLessThan(critChance(at(l)) - critChance(at(l - 1))); }
  expect(critChance(id => (id === 'crit.chance' ? 1e9 : 1))).toBeLessThan(0.66);
  for (let n = 1; n < 60; n++) expect(critGap(n)).toBeLessThan(0.2); // the ⏱ never gets this fast
  const g = Game.fresh(1); g.rotate(only(g, 'generator').id);
  g.luck = () => 0;
  g.step(5); expect([g.total, g.stats.criticals]).toEqual([1n, undefined]); // no chance yet
  g.ups['crit.chance'] = 1; g.ups['crit.bonus'] = 2; g.events = [];
  g.step(5); expect([g.total, g.best, g.stats.criticals]).toEqual([2n, 1n, 1]); // the first of four
  g.step(critGap(1)); expect(g.total).toBe(3n);
  g.step(critGap(2) + critGap(3) + 1e-9); expect([g.total, g.burst, g.beat < 0.001]).toEqual([5n, null, true]);
  expect(g.events.flatMap(e => (e.kind === 'critical' ? [[e.nth, e.of]] : []))).toEqual([[1, 4], [2, 4], [3, 4], [4, 4]]);
  expect([g.stats.criticals, g.stats.pulses]).toEqual([1, 2]); // extra pulses are never critical, and not another time round
  g.luck = () => 0.9; g.step(5); expect([g.total, g.burst]).toEqual([6n, null]);
  g.ups['crit.bonus'] = 48; g.luck = () => 0; g.step(5); g.step(4); expect([g.total, g.burst]).toEqual([56n, null]); // 50 of them in under 4 seconds
});
test('criticals pay the same on average while the game is closed', () => {
  const g = Game.fresh(1); g.rotate(only(g, 'generator').id);
  g.ups = { 'generator.val': 4 }; g.solve(); expect(g.collectAway(500)).toBe(16n);
  g.ups = { 'generator.val': 9, away: 1e9, 'crit.chance': 5, 'crit.bonus': 8, pulse: 10 };
  let dice = 7; g.luck = () => (dice = (dice * 48271) % 2147483647) / 2147483647;
  const away = Number(g.collectAway(20_000)), was = Number(g.total);
  for (let i = 0; i < 200_000; i++) { g.step(0.1); g.events.length = 0; }
  expect((Number(g.total) - was) / away).toBeCloseTo(1, 1);
  g.ups['away.bear'] = 0; const once = g.collectAway(500); g.ups['away.bear'] = 1; expect(g.collectAway(500)).toBe((once as bigint) * 2n);
});
test('every object changes something', () => {
  const make = (t: NodeType, id: string, ...got: number[]) => [0, 1].map(on => Number(NODES[t].make(got.map(BigInt), x => (on && x === id ? 1 : 0)).val));
  expect(make('seven', 'seven.more')).toEqual([7, 77]);
  expect(make('prime', 'prime.more', 13)).toEqual([130, 1300]);
  expect(make('square', 'square.more', 9)).toEqual([225, 900]);
  expect([make('mirror', 'mirror.best', 12), make('mirror', 'mirror.best', 21)]).toEqual([[21, 21], [12, 21]]);
  expect(make('concat', 'concat.best', 12, 34)).toEqual([1234, 3412]);
  expect([make('splitter', 'splitter.twice', 5), make('copier', 'copier.twice', 5)]).toEqual([[5, 10], [5, 10]]);
  const g = Game.fresh(1), price = g.chunkPrice(1, 0), pace = g.interval;
  g.ups = { 'land.map': 1, 'pulse.shoes': 1 };
  expect([price, g.chunkPrice(1, 0)]).toEqual([20n, 2n]); expect(g.interval).toBeCloseTo(pace * 0.9);
  expect([critChance(id => Number(id === 'crit.clover')), critPulses(id => Number(id === 'crit.gloves'))]).toEqual([0.05, 5]);
  expect(new Set(THINGS.map(u => u.name)).size).toBe(THINGS.length);
  expect(new Set(THINGS.map(u => u.icon)).size).toBe(THINGS.length);
});
test('the Shop sells each object once, and chests never hold them', () => {
  const g = Game.fresh(3); g.got = new Set(ACHIEVEMENTS.map(a => a.id));
  const had = g.coins;
  expect([g.shop('pulse.shoes'), g.up('pulse.shoes'), had - g.coins, g.shop('pulse.shoes'), had - g.coins]).toEqual([true, 1, 10, false, 10]);
  for (const u of THINGS) if (u.coins) expect(CHEST_PRIZES).not.toContain(u.id);
  expect(fromText(toText(g)).game.up('pulse.shoes')).toBe(1);
  expect(g.canBuy('pulse.shoes')).toBe(false); // not for stars
});
test('the Golden compass comes to the Shop with the Multiplier, and whoever has it keeps it', () => {
  const g = Game.fresh(3); g.got = new Set(ACHIEVEMENTS.map(a => a.id));
  g.won = winsFor('multiplier') - 1; expect([g.inShop('land.map'), g.shop('land.map'), g.spent]).toEqual([false, false, 0]);
  expect(THINGS.filter(u => u.coins && !g.inShop(u.id)).map(u => u.id)).toEqual(['land.map']);
  g.won++; expect([g.inShop('land.map'), g.shop('land.map'), g.up('land.map')]).toEqual([true, true, 1]);
  const early = Game.fresh(1); early.ups = { 'land.map': 1 };
  const back = fromText(toText(early)).game; expect([back.up('land.map'), back.inShop('land.map'), back.chunkPrice(1, 0)]).toEqual([1, true, 2n]);
});
test('whatever order things used to be won in, nobody loses a piece or upgrade', () => {
  const orders: Record<number, string> = {
    16: 'adder generator.val stacker pulse splitter inc.val round stacker.val crit.chance multiplier land expander round.val crit.bonus expo',
    17: 'adder generator.val stacker crit.chance pulse inc.val splitter crit.bonus stacker.val round multiplier land expander round.val expo',
    18: 'adder generator.val round stacker crit.chance pulse inc.val round.val splitter stacker.val crit.bonus multiplier expander land expo',
    19: 'crit.chance adder generator.val round stacker pulse inc.val round.val splitter stacker.val crit.bonus multiplier expander land expo',
    20: 'crit.chance generator.val adder round stacker pulse inc.val round.val splitter stacker.val crit.bonus multiplier expander land expo',
    21: 'inc round stacker adder generator.val inc.val round.val stacker.val splitter multiplier expander expo',
    22: 'inc round stacker generator.val adder inc.val round.val stacker.val splitter multiplier expander expo',
  };
  for (const [v, order] of Object.entries(orders)) for (let won = 0, was = order.split(' '); won <= was.length; won++) {
    const g = Game.fresh(1); g.won = won; g.best = 50n; g.goal = 75n; g.ups = { 'crit.bonus': 60, ...(won > was.indexOf('round.val') ? { 'round.val': 2 } : {}) };
    const back = fromText(toText(g).replace(/"v":\d+/, `"v":${v}`)).game, had = was.slice(0, won);
    const has = (id: string) => (TRACK.some(w => w.piece === id) ? back.isUnlocked(id as NodeType) : back.canSeeUpgrade(id));
    expect(['inc', ...had].filter(id => !has(id)), `version ${v}, ${won} won`).toEqual([]);
    expect(back.up('crit.bonus')).toBe(48);
    expect(back.up('round.val')).toBe((had.includes('round.val') ? 2 : 0) + (Number(v) < 18 && had.includes('round') ? 1 : 0)); // the same number as before
    expect(gte(goalFor(back.won, back.best), back.goal)).toBe(true);
    if (!won) { g.best = 1n; expect(fromText(toText(g).replace(/"v":\d+/, `"v":${v}`)).game.won).toBe(0); } // hardly begun: starts with the first puzzle
    const again = fromText(toText(back)).game; expect([again.won, again.goal, again.ups, again.earned]).toEqual([back.won, back.goal, back.ups, back.earned]); // and only once
  }
});
test('version 15 factories keep what they won, and swap far-away power for something else', () => {
  const old = (won: number, extra = {}, nodes: object[] = []) => fromText(JSON.stringify({ v: 15, at: 1, owner: 'A', seed: 1, total: '100', peak: '9000000000', biggest: '1', best: '5000', chunks: ['0,0'], ups: {}, found: [], opened: 0, boxes: {}, won, goal: '10000000', nodes, ...extra })).game;
  const sale = (g: Game) => ['crit.chance', 'round.val', 'crit.bonus'].map(id => g.canSeeUpgrade(id));
  expect([sale(old(8)), old(8).goal, old(8).isUnlocked('multiplier')]).toEqual([[true, true, true], 5500n, false]);
  expect([sale(old(9)), old(9).isUnlocked('multiplier'), old(9).isUnlocked('expander')]).toEqual([[true, true, true], true, false]);
  expect([sale(old(11)), old(11).isUnlocked('expander'), old(11).goal]).toEqual([[true, true, true], true, 10n ** 48n]);
  expect([sale(old(12)), old(12).isUnlocked('expo')]).toEqual([[true, true, true], false]);
  expect([sale(old(13)), old(13).isUnlocked('expo')]).toEqual([[true, true, true], true]);
  expect([old(1).goal, old(2).goal]).toEqual([5500n, 5500n]); // a goal set far too high comes down
  const g = old(11, { ups: { 'plants.far': 2, 'adder.way': 1 } });
  expect([g.ups, g.found]).toEqual([{ 'adder.way': 1, 'round.val': 1, 'crit.chance': 1, pass: 1 }, []]); // the first two chests of today
  expect(old(11, {}, [{ id: 1, type: 'expander', cx: 0, cy: 0, rot: 0, spent: '40' }]).running).toBe(true);
});
