import { expect, test } from 'vitest';
import { ERAS, GOAL, contrast, eraOf } from '../src/eras';
import { TRACKS, hertz, note, readTune } from '../src/music';
import { cmp, fmt, pow10, tower } from '../src/num';

test('eras come in order and end at a googolplex', () => {
  for (let i = 1; i < ERAS.length; i++) expect(cmp(ERAS[i].at, ERAS[i - 1].at)).toBeGreaterThan(0);
  expect(fmt(GOAL)).toBe('1 googolplex');
  expect([0n, 999n, 1000n, pow10(100), tower(1, 5000), tower(2, 99), GOAL, tower(9, 50)].map(eraOf)).toEqual([0, 0, 1, 6, 7, 7, 8, 8]);
  expect(TRACKS.length).toBe(ERAS.length);
});
test('words can be read in every era', () => {
  for (const [i, { colors: c }] of ERAS.entries()) for (const [ink, paper] of [[c.words, c.land], [c.words, c.poor], ['#ffffff', c.navy], ['#ffffff', c.card], ['#26314a', c.paper]])
    expect(contrast(ink, paper), `era ${i}: ${ink} on ${paper}`).toBeGreaterThan(4.5);
});
test('every tune is 8 full bars, in range, and starts bars on friendly notes', () => {
  for (const [i, k] of TRACKS.entries()) {
    const bars = k.tune.split('|').map(b => b.trim().split(/\s+/));
    expect(bars.map(b => b.length), `track ${i}`).toEqual(Array(8).fill(8));
    expect(k.chords.length).toBe(8);
    for (const n of readTune(k.tune)) {
      expect(n.step >= 1 && n.step <= 14).toBe(true);
      expect(hertz(note(k, n.step))).toBeLessThan(1400);
      // Notes that open a bar belong to its chord, so nothing sounds wrong.
      if (n.at % 8 === 0) expect([0, 2, 4], `track ${i}, bar ${n.at / 8 + 1}`).toContain((((n.step - k.chords[n.at / 8]) % 7) + 7) % 7);
    }
  }
});
