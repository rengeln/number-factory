import { expect, test } from 'vitest';
import { E, N, S, W } from '../src/defs';
import { LEVELS } from '../src/levels';
import { LETTERS, PuzzleGame, firstOf, readProgress, wishOf, wishText, writeProgress } from '../src/puzzle';
import { ERAS } from '../src/eras';
import { SOLUTIONS } from './solutions';

const sorted = (s: string) => [...s].sort().join('');
const used = (n: number) => SOLUTIONS[n - 1].split(' ').map(p => p[0]).join('');
const opened = (g: PuzzleGame) => g.events.splice(0).filter(e => e.kind === 'open').length;

test('there are 100 puzzles, no two alike, and each has one box', () => {
  expect([LEVELS.length, SOLUTIONS.length]).toEqual([100, 100]);
  expect(new Set(LEVELS.map(l => `${l.goal} ${l.has} ${l.map.join('|')}`)).size).toBe(100);
  for (const l of LEVELS) { expect(l.map.join('').match(/X/g)).toHaveLength(1); expect(l.map.join('')).toMatch(/^[X. ]+$/); expect(Math.max(l.map.length, ...l.map.map(r => r.length))).toBeLessThanOrEqual(7); }
});
test('every puzzle can be solved with the pieces it gives', () => {
  LEVELS.forEach((level, i) => {
    const g = new PuzzleGame(level), n = i + 1;
    g.step(2); expect(opened(g), `puzzle ${n} starts unsolved`).toBe(0);
    g.restore(SOLUTIONS[i]);
    expect(g.pieces.length, `puzzle ${n}: every piece fits`).toBe(SOLUTIONS[i].split(' ').length);
    expect(g.met, `puzzle ${n}`).toBe(true);
    expect(g.pieces.every(p => p.useful), `puzzle ${n}: no piece is wasted`).toBe(true);
    g.step(1); expect(opened(g)).toBe(0); g.step(1.1); expect(opened(g)).toBe(1); // on the ⏱
    g.step(2.1); expect(opened(g)).toBe(0); // only once
  });
});
test('early puzzles give exactly the pieces needed, and later ones a few more', () => {
  for (let n = 1; n <= 40; n++) expect(sorted(LEVELS[n - 1].has), `puzzle ${n}`).toBe(sorted(used(n)));
  const extra = LEVELS.map((l, i) => l.has.length - used(i + 1).length);
  expect(extra.every(x => x >= 0 && x <= 5)).toBe(true);
  expect(extra.slice(80).every(x => x > 0)).toBe(true);
});
test('pieces turn up a few at a time, and the last puzzle wants a googol', () => {
  const firsts = Object.values(LETTERS).map(firstOf);
  expect(Math.min(...firsts)).toBe(1); // all of them are used somewhere
  for (let n = 4; n <= 100; n++) expect(firsts.filter(f => f === n).length, `puzzle ${n}`).toBeLessThanOrEqual(1);
  expect(wishOf(LEVELS[99].goal)).toEqual({ want: 10n ** 100n });
  expect(ERAS.length).toBeGreaterThan(1);
});
test('a puzzle gives only so many pieces, all free, and only its own squares', () => {
  const g = new PuzzleGame({ goal: '4', has: 'gsi', map: ['.. ', '.X.'] });
  expect([g.isUnlocked('generator'), g.isUnlocked('round'), g.spare('generator'), g.frontier(), g.chunks.size]).toEqual([true, false, 1, [], 1]);
  expect([g.build('round', 0, 0), g.build('generator', 2, 0), g.build('generator', 1, 1), g.build('generator', 5, 5)]).toEqual([null, null, null, null]);
  const a = g.build('generator', 0, 0, S)!; expect([g.spare('generator'), g.build('generator', 1, 0)]).toEqual([0, null]);
  expect([g.move(a.id, 2, 0), g.move(a.id, 1, 1), g.move(a.id, 0, 1), g.box.made]).toEqual([false, false, true, 0n]);
  for (let i = 0; i < 3; i++) g.rotate(a.id); expect([a.rot, g.box.made]).toEqual([E, 1n]);
  g.remove(a.id); expect(g.spare('generator')).toBe(1);
  const s = g.build('stacker', 1, 0)!; expect([g.demand, g.running]).toEqual([0, true]); // no power here
  g.remove(s.id); expect(g.remove(g.box.id)).toBe(false);
});
test('a wrong number says so once, and a right one can be undone and done again', () => {
  const g = new PuzzleGame({ goal: '2', has: 'gg', map: ['...', '.X.', '...'] }), wrong = () => g.events.splice(0).filter(e => e.kind === 'wrong').length;
  g.build('generator', 0, 1); g.step(2.1); expect(wrong()).toBe(1); g.step(2.1); expect(wrong()).toBe(0);
  const b = g.build('generator', 2, 1, W)!; expect([g.met, g.done]).toEqual([true, false]);
  g.step(2.1); expect([opened(g), g.done, g.box.trick]).toEqual([1, true, 'solved']);
  g.rotate(b.id); expect(g.box.trick).toBeUndefined(); g.step(2.1); expect(g.done).toBe(false);
  for (let i = 0; i < 3; i++) g.rotate(b.id); g.step(2.1); expect(opened(g)).toBe(1);
  const back = new PuzzleGame(g.level); back.restore(g.layout()); expect([back.layout(), back.met]).toEqual([g.layout(), true]);
  back.restore('x0,0,0 g9,9,0 nonsense g0,0,7'); expect(back.pieces.length).toBe(2); // only what fits
});
test('a loop stops a puzzle, and a black hole never changes Entanglers there', () => {
  const g = new PuzzleGame({ goal: '3', has: 'gEE', map: ['...X'] });
  g.build('entangler', 0, 0); g.build('entangler', 1, 0); expect([g.hole, g.running, g.met, g.up('hole')]).toEqual([true, false, false, 0]);
  g.step(2.1); expect(g.events).toEqual([]);
});
test('what a box can want', () => {
  expect([wishOf('24'), wishOf('100+'), wishOf('prime'), wishOf('square 50+')]).toEqual([{ want: 24n }, { least: 100n }, { rule: 'prime' }, { rule: 'square', least: 50n }]);
  const met = (goal: string, n: number) => { const g = new PuzzleGame({ goal, has: 'g', map: ['.X'] }); g.box.made = BigInt(n); return g.met; };
  expect([met('100+', 99), met('100+', 100), met('prime 10+', 7), met('prime 10+', 12), met('prime 10+', 13), met('palindrome', 121), met('palindrome', 7), met('24', 25)]).toEqual([false, true, false, false, true, true, false, false]);
  expect(wishText(wishOf('prime 10+'), String)).toBe('a prime number, like 7 or 13, and 10 or more');
});
test('progress is kept, and anything strange in it is dropped', () => {
  const p = readProgress({ solved: [3, 1, 0, 101, 'x', 2.5], now: 7, layouts: { 7: 'g0,0,0', 200: 'g', 8: 5 } });
  expect(writeProgress(p)).toEqual({ solved: [1, 3], now: 7, layouts: { 7: 'g0,0,0' } });
  for (const bad of [null, 5, 'x', { solved: 4, now: 999 }]) expect(writeProgress(readProgress(bad))).toEqual({ solved: [], now: 1, layouts: {} });
  expect([N, E]).toEqual([3, 0]);
});
