// A simulated player: checks that big numbers keep arriving, neither at once nor never.
// A casual one has few ideas; an expert tries hundreds and never pauses, so it sets the upper limit.
// It draws random paths into the Exit and each Power Plant. The shape of a path decides its
// pieces: right turns are Incrementers, left turns Expanders or Stackers, straight squares Round Ups.
import { expect } from 'vitest';
import { Basic, N, NODES, RULES, STEP, TRACK, UPGRADES, plantNeed, plantPower, powerOf, puzzleNumber, value } from '../src/defs';
import { Game, GNode } from '../src/game';
import { POOL, layout } from './puzzle';
import { Num, add, cmp, fmt, gt, gte, mul, pow10 } from '../src/num';

type Path = { squares: { type: Basic; cx: number; cy: number; rot: number }[]; val: Num; power: number; cost: Num };

const HANDS = 4;
/** `think` is seconds between ideas, `ideas` how many layouts are tried each time. */
export function play(seed: number, think: number, ideas: number) {
  const g = Game.fresh(seed);
  let dice = seed + 7;
  g.luck = () => (dice = (dice * 48271) % 2147483647) / 2147483647;
  let r = seed + 1;
  const rnd = (n: number) => { r = (r * 48271) % 2147483647; return r % n; };
  /** Seconds played, and when the hands are free again: putting a piece down takes a few seconds. */
  let t = 0, busy = 0;
  const mine = new Map<number, number[]>(); // building -> pieces feeding it
  g.rotate([...g.nodes.values()].find(n => n.type === 'generator')!.id);
  mine.set([...g.nodes.values()].find(n => n.type === 'exit')!.id, [[...g.nodes.values()].find(n => n.type === 'generator')!.id]);

  /** Walk backwards from the building, then work out the numbers forwards. Expanders go nearest the building, as many as `budget` power can run. */
  const sketch = (goal: GNode, open: (x: number, y: number) => boolean, max: number, budget: number, side = rnd(4)): Path | null => {
    const steps: { cx: number; cy: number; dir: number; grow: boolean }[] = [];
    let dir = side, cx = goal.cx - STEP[dir][0], cy = goal.cy - STEP[dir][1];
    const used = new Set<string>();
    while (steps.length < max && open(cx, cy) && !used.has(`${cx},${cy}`)) {
      const pick = rnd(10), grow = g.isUnlocked('expander') && budget >= powerOf('expander') && rnd(10) < 7; steps.push({ cx, cy, dir, grow }); used.add(`${cx},${cy}`);
      const on = g.isUnlocked('round'), back = !g.isUnlocked('stacker') || budget < 1 ? (on && pick < 5 ? 0 : 3) : pick < 5 ? 1 : pick < 8 || !on ? 3 : 0; // came from: right for a left turn, and so on
      if (back === 1) budget -= powerOf(grow ? 'expander' : 'stacker');
      dir = (dir + back) % 4; // the direction the number was heading before this square
      cx -= STEP[dir][0]; cy -= STEP[dir][1];
    }
    if (!steps.length) return null;
    steps.reverse();
    let val = value('generator', g.up), power = 0, cost: Num = 0n;
    const owned = new Map<Basic, number>();
    const squares = steps.map((s, i) => {
      const heading = i ? steps[i - 1].dir : s.dir, turn = (s.dir - heading + 4) % 4;
      const type: Basic = !i ? 'generator' : turn === 1 ? 'inc' : turn === 3 ? (s.grow ? 'expander' : 'stacker') : 'round';
      if (type === 'inc') val = add(val, value('inc', g.up)); else if (type === 'stacker') { val = mul(val, value('stacker', g.up)); power += powerOf(type); }
      else if (type === 'round') val = NODES.round.make([val], g.up).val; else if (type === 'expander') { val = NODES.expander.make([val], g.up).val; power += powerOf(type); }
      owned.set(type, (owned.get(type) ?? 0) + 1);
      return { type, cx: s.cx, cy: s.cy, rot: heading };
    });
    for (const [type, n] of owned) for (let i = 0, have = g.count(type); i < n; i++) cost = add(cost, type === 'generator' && have + i === 0 ? 0n : mul(g.priceOf(type), 2n ** BigInt(i)));
    return { squares, val, power, cost };
  };
  const clear = (id: number) => { for (const n of mine.get(id) ?? []) g.remove(n); mine.delete(id); };
  const lay = (id: number, p: Path) => {
    const made: number[] = [];
    for (const s of p.squares) { const n = g.build(s.type, s.cx, s.cy, s.rot); if (!n) { made.forEach(m => g.remove(m)); return false; } made.push(n.id); }
    mine.set(id, made); busy = t + HANDS * made.length;
    return true;
  };

  const seen: string[] = [];
  const wins: number[] = []; // when each thing was won
  const goals = [3, 6, 9, 12, 18, 24, 36, 48, 70, 100];
  let stopped = 0;
  for (; t < 5 * 3600 && !gte(g.peak, pow10(100)); t++) {
    for (let i = 0; i < 5; i++) g.step(0.2);
    g.events.length = 0;
    if (!g.running) stopped++;
    while (goals.length && gte(g.peak, pow10(goals[0]))) { seen.push(`${(t / 60).toFixed(0)}m 10^${goals.shift()} (power ${g.demand}/${g.supply}, land ${g.chunks.size}, boxes ${g.opened}/${g.opened + g.count('box')}, plants ${[...g.nodes.values()].filter(n => n.power && n.type === 'plant').length}/${g.count('plant')})`); }
    while (wins.length < g.won) { const w = TRACK[wins.length]; seen.push(`${(t / 60).toFixed(1)}m won ${w.piece ?? w.upgrade}`); wins.push(t); }
    if (t % think || t < busy) continue;
    for (const u of UPGRADES) if (!/adder|multiplier|expo|way/.test(u.id) && g.canSeeUpgrade(u.id) && g.up(u.id) < u.max && gte(g.total, mul(u.price(g.up(u.id)), u.max === 1 || u.id === 'pulse' || !g.isUnlocked('expander') ? 1n : 3n))) g.buyUpgrade(u.id);
    const best = g.frontier().sort((a, b) => cmp(g.chunkPrice(...a), g.chunkPrice(...b)) || Number(g.feature(...b) === 'plant') - Number(g.feature(...a) === 'plant'))[0];
    if (g.isUnlocked('expander') || gte(mul(g.gain, 15n), g.chunkPrice(...best))) g.buyChunk(...best);
    const exit = [...g.nodes.values()].find(n => n.type === 'exit')!;
    // Early on, save up for an upgrade that is a few minutes away instead of spending it all on pieces.
    const saving = !g.isUnlocked('expander') && UPGRADES.some(u => /val|pulse/.test(u.id) && g.canSeeUpgrade(u.id) && gt(mul(g.gain, 40n), u.price(g.up(u.id))));
    // First a Generator on every side of the Exit.
    if (!g.isUnlocked('inc')) {
      for (let k = 0; k < 4; k++) { const n = g.isFree(exit.cx - STEP[k][0], exit.cy - STEP[k][1]) && gte(g.total, g.priceOf('generator')) ? g.build('generator', exit.cx - STEP[k][0], exit.cy - STEP[k][1], k) : null; if (n) mine.get(exit.id)!.push(n.id); }
      continue;
    }
    // Then a pinwheel round it, one arm at a time.
    if (!g.isUnlocked('stacker') && !gte(g.gain, 8n)) {
      if (g.total !== 0n && !g.count('inc') && gte(g.total, 4n)) clear(exit.id);
      for (let k = 0; k < 4; k++) {
        const [gx, gy] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k], [ix, iy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][k];
        if (!g.isFree(exit.cx + gx, exit.cy + gy) || !g.isFree(exit.cx + ix, exit.cy + iy) || !gte(g.total, add(g.priceOf('generator'), g.priceOf('inc')))) continue;
        const a = g.build('generator', exit.cx + gx, exit.cy + gy, k)!, b = g.build('inc', exit.cx + ix, exit.cy + iy, k)!;
        mine.set(exit.id, [...(mine.get(exit.id) ?? []), a.id, b.id]);
      }
      continue;
    }
    // Stronger pieces can feed a Power Plant with less power than it took before.
    const fed = [...g.nodes.values()].filter(n => n.type === 'plant' && n.power && mine.get(n.id)?.some(i => g.nodes.get(i)?.power));
    if (fed.length && !rnd(3)) {
      const plant = fed[rnd(fed.length)], old = mine.get(plant.id)!.map(i => g.nodes.get(i)!), used = old.reduce((a, n) => a + n.power, 0), refund = old.reduce((a, n) => add(a, n.spent), 0n as Num);
      let pick: Path | null = null;
      for (let i = 0; i < ideas; i++) { const p = sketch(plant, (x, y) => g.isFree(x, y) || old.some(n => n.cx === x && n.cy === y), 22, used - 1); if (p && p.power < (pick?.power ?? used) && gte(p.val, plantNeed(g.plantDistance(plant), g.up)) && gte(add(g.total, refund), p.cost)) pick = p; }
      if (pick) { clear(plant.id); lay(plant.id, pick); }
    }
    // Then a better path for one side at a time, until there are Expanders.
    if (!g.isUnlocked('expander')) {
      // A Power Plant that can be fed makes room for more Stackers. The Exit lends its pieces if it has to.
      const near = [...g.nodes.values()].filter(n => n.type === 'plant' && !n.power).sort((a, b) => g.plantDistance(a) - g.plantDistance(b))[0];
      if (near && g.isUnlocked('stacker')) {
        const lent = (mine.get(exit.id) ?? []).map(i => g.nodes.get(i)!), refund = lent.reduce((a, n) => add(a, n.spent), 0n as Num), power = g.supply - g.demand + lent.reduce((a, n) => a + n.power, 0), gives = plantPower(g.plantDistance(near), g.up);
        let pick: Path | null = null;
        for (let i = 0; i < ideas; i++) { const p = sketch(near, (x, y) => g.isFree(x, y) || lent.some(n => n.cx === x && n.cy === y), 12, Math.min(power, gives - 1)); if (p && gte(p.val, plantNeed(g.plantDistance(near), g.up)) && gte(add(g.total, refund), p.cost) && (!pick || p.power < pick.power)) pick = p; }
        if (pick) { if (pick.squares.some(s => !g.isFree(s.cx, s.cy)) || gt(pick.cost, g.total) || pick.power > g.supply - g.demand) clear(exit.id); lay(near.id, pick); continue; }
      }
      if (!g.gain && !gte(g.total, g.priceOf('generator'))) for (const id of [...mine.keys()]) clear(id); // broke, with nothing coming in: take it all back and start again
      if (!g.gain && g.isFree(exit.cx - 1, exit.cy)) { const n = g.build('generator', exit.cx - 1, exit.cy, 0); if (n) mine.set(exit.id, [...(mine.get(exit.id) ?? []), n.id]); }
      if (saving && rnd(4)) continue;
      const side = rnd(4), all = (mine.get(exit.id) ?? []).map(i => g.nodes.get(i)!), whole = !rnd(4), arm: GNode[] = whole ? [...all] : []; // now and then: would one long line beat everything there is?
      if (!whole) for (let at = g.nodeAt(exit.cx - STEP[side][0], exit.cy - STEP[side][1]); at && all.includes(at) && !arm.includes(at) && (arm.length ? at.feeds.includes(arm[arm.length - 1].id) : at.feeds.includes(exit.id));) {
        arm.push(at);
        const last: GNode = at; at = all.find(n => n.feeds.includes(last.id));
      }
      const now = whole ? g.gain : arm[0]?.made ?? 0n, back = arm.reduce((a, n) => add(a, n.spent), 0n as Num);
      let top: Path | null = null;
      for (let i = 0; i < ideas; i++) {
        const p = sketch(exit, (x, y) => g.isFree(x, y) || arm.some(n => n.cx === x && n.cy === y), 12, g.supply - g.demand + arm.reduce((a, n) => a + n.power, 0), side);
        if (p && gte(add(g.total, back), p.cost) && gt(p.val, top?.val ?? now)) top = p;
      }
      if (top) {
        for (const n of arm) g.remove(n.id);
        const rest = all.filter(n => !arm.includes(n)).map(n => n.id);
        if (lay(exit.id, top)) mine.set(exit.id, [...rest, ...mine.get(exit.id)!]); else mine.set(exit.id, rest);
      }
      continue;
    }
    // Feed the easiest hungry plant.
    const plant = [...g.nodes.values()].filter(n => n.type === 'plant' && !n.power).sort((a, b) => g.plantDistance(a) - g.plantDistance(b))[0];
    if (plant) {
      const d = g.plantDistance(plant), keep = mine.get(exit.id)?.map(i => g.nodes.get(i)!) ?? [];
      const refund = keep.reduce((a, n) => add(a, n.spent), 0n as Num);
      let pick: Path | null = null;
      for (let i = 0; i < ideas; i++) {
        const p = sketch(plant, (x, y) => g.isFree(x, y) || keep.some(n => n.cx === x && n.cy === y), 22, plantPower(d, g.up) - 1);
        if (p && gte(p.val, plantNeed(d, g.up)) && p.power < plantPower(d, g.up) && gte(add(g.total, refund), p.cost) && (!pick || p.power < pick.power || (p.power === pick.power && p.squares.length < pick.squares.length))) pick = p;
      }
      if (pick) {
        if (pick.squares.some(s => !g.isFree(s.cx, s.cy)) || gt(pick.cost, g.total)) clear(exit.id);
        lay(plant.id, pick);
      }
    }
    // A box that has opened frees its pieces, then every few minutes one puzzle gets solved.
    // It may borrow the Exit's power and squares: they go back when it opens.
    for (const id of [...mine.keys()]) if (!g.nodes.has(id)) clear(id);
    const boxes = [...g.nodes.values()].filter(n => n.type === 'box' && !mine.has(n.id));
    if (boxes.length && !rnd(3)) {
      const box = boxes[rnd(boxes.length)], lent = mine.get(exit.id)?.map(i => g.nodes.get(i)!) ?? [], keep = mine.get(exit.id) ?? [];
      const free = g.supply - g.demand, all = free + lent.reduce((a, n) => a + n.power, 0);
      const ideas = POOL.filter(r => (box.rule ? RULES[box.rule].ok(puzzleNumber(r, g.up)) : r === box.recipe)), recipe = ideas[0];
      if (!recipe) continue;
      let plan = layout(g, box, recipe, (x, y) => g.isFree(x, y), 4000), power = plan?.reduce((a, s) => a + powerOf(s.type), 0) ?? 0;
      if ((!plan || power > free) && lent.length) {
        const old = lent.map(n => ({ type: n.type as Basic, cx: n.cx, cy: n.cy, rot: n.rot }));
        clear(exit.id);
        plan = layout(g, box, recipe, (x, y) => g.isFree(x, y), 4000); power = plan?.reduce((a, s) => a + powerOf(s.type), 0) ?? 0;
        if (!plan || power > all || plan.some(s => !g.isUnlocked(s.type)) || !lay(box.id, { squares: plan, val: 0n, power, cost: 0n })) lay(exit.id, { squares: old, val: 0n, power: 0, cost: 0n });
      } else if (plan && keep.length && plan.every(s => g.isUnlocked(s.type))) lay(box.id, { squares: plan, val: 0n, power, cost: 0n });
    }
    // Improve the path into the Exit.
    const old = mine.get(exit.id)?.map(i => g.nodes.get(i)!) ?? [];
    const spare = g.supply - g.demand + old.reduce((a, n) => a + n.power, 0), refund = old.reduce((a, n) => add(a, n.spent), 0n as Num);
    let top: Path | null = null;
    for (let i = 0; i < ideas; i++) {
      const p = sketch(exit, (x, y) => g.isFree(x, y) || old.some(n => n.cx === x && n.cy === y), 26, spare);
      if (p && p.power <= spare && gte(add(g.total, refund), p.cost) && gt(p.val, top?.val ?? g.gain)) top = p;
    }
    if (top && (gt(top.val, mul(g.gain, 2n)) || !gte(g.gain, 20n))) { clear(exit.id); if (!lay(exit.id, top)) lay(exit.id, { squares: [{ type: 'generator', cx: exit.cx - 1, cy: exit.cy, rot: 0 }], val: 1n, power: 0, cost: 0n }); }
    if (!g.gain) { clear(exit.id); const c = g.build('generator', exit.cx, exit.cy - 1, 1) ?? g.build('generator', exit.cx, exit.cy + 1, N); if (c) mine.set(exit.id, [c.id]); }
  }
  g.check();
  return { g, seen, t, stopped, peak: g.peak, wins };
}

/** Plays, logs when each size of number was first reached, and checks it was neither stuck nor instant. */
export function check(who: 'casual' | 'expert', seed: number) {
  const began = Date.now(), { seen, t, stopped, peak, wins } = who === 'casual' ? play(seed, 45, 15) : play(seed, 10, 700);
  console.log(`--- ${who}, seed ${seed}, ${((Date.now() - began) / 1000).toFixed(1)}s to simulate, ${(t / 60).toFixed(0)} minutes, ${fmt(peak)}\n${seen.join('\n')}`);
  for (let i = 1; i < wins.length; i++) expect(wins[i], 'two things won at once').toBeGreaterThan(wins[i - 1]);
  expect(gt(peak, 10n ** 12n)).toBe(true);
  expect(stopped).toBeLessThan(t / 10);
}
