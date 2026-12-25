import { expect, test } from 'vitest';
import { NODES, UPGRADES } from '../src/defs';
import { Game } from '../src/game';
import { LONGEST, Log, mailLink } from '../src/log';
import { pow10 } from '../src/num';

const start = () => { const g = Game.fresh(1), log = Log.fresh(g, false, 0); log.open(g, 0); let now = 0; const wait = (s: number) => { for (let i = 0; i < s; i++) log.watch(g, 1, (now += 1000)); }; return { g, log, wait, skip: (s: number) => { now += s * 1000; } }; };

test('the log notes when things first happen, and how many', () => {
  const { g, log, wait } = start(); g.total = 10n ** 6n;
  log.touch(); wait(10); expect(log.d.items).toEqual({});
  g.build('generator', 2, 1); wait(5); g.build('generator', 0, 0); g.won = 2; g.best = 100n; wait(5);
  g.ups['generator.val'] = 3; g.buyChunk(1, 0); wait(1);
  expect(log.d.items).toEqual({ generator: [11, 2], 'generator.val': [21, 3], 'crit.chance': [21, 1] }); // from the chest
  expect([log.d.won, log.d.sizes, log.d.land]).toEqual([[16, 16], { 1: 16, 2: 16 }, { 2: 21 }]);
  wait(60); expect([log.d.open, log.d.active]).toEqual([81, 29]);
});
test('the log counts stops, waits and visits', () => {
  const { g, log, wait, skip } = start(); g.solve = () => {};
  for (const why of ['loop', 'hole'] as const) { g.running = false; g[why] = true; wait(4); g.running = true; g[why] = false; wait(1); }
  g.running = false; wait(3); expect(log.d.stops).toEqual({ loop: [1, 4], hole: [1, 4], power: [1, 3] });
  g.running = true; wait(87); g.won = 1; wait(1); expect(log.d.quiet).toEqual([[0, 101]]);
  expect(log.d.visits).toBe(1); skip(700); wait(5); expect([log.d.visits, log.d.lengths]).toEqual([2, [101, 5]]);
  log.watch(g, 5000); expect(log.d.open).toBe(106); // time in the background isn't play
});
test('a log that starts late says so', () => {
  const g = Game.fresh(1); g.won = 3; g.best = 500n; g.ups['generator.val'] = 4;
  const log = Log.fresh(g, true); log.open(g); log.watch(g, 1);
  expect([log.d.won, log.d.items]).toEqual([[-1, -1, -1], { generator: [-1, 1], 'generator.val': [-1, 4] }]);
  expect(log.text(g)).toContain('generator.val:x:4');
});
test('a log from a couple of hours of play fits in the email', () => {
  const { g, log, wait } = start(); g.won = 14; g.best = pow10(30); for (let i = 0; i < 20; i++) g.chunks.add(`90,${i}`);
  log.d.open = 7000; for (const u of UPGRADES.filter(u => !u.boxed)) g.ups[u.id] = Math.min(u.max, 25);
  for (const u of UPGRADES.filter(u => u.boxed).slice(0, 14)) g.ups[u.id] = 1;
  wait(1); for (const t of Object.keys(NODES).filter(t => !['exit', 'plant', 'box'].includes(t))) log.d.items[t] = [6500, 40];
  log.d.lengths = Array(8).fill(900); log.d.stops = { power: [12, 400], loop: [5, 100] };
  const { url, whole } = mailLink(log.text(g)); expect(url.length).toBeLessThan(LONGEST); expect(whole).toBe(true);
});
test('the log leaves out the name, and a very long one is pasted instead', () => {
  const { g, log, wait } = start(); g.owner = 'Zebedee'; wait(1);
  expect(log.text(g) + JSON.stringify(log.d)).not.toContain('Zebedee');
  g.won = 15; g.best = pow10(5000); for (let i = 0; i < 80; i++) g.chunks.add(`90,${i}`);
  for (const u of UPGRADES) g.ups[u.id] = Math.min(u.max, 140);
  log.d.open = 20000; wait(1);
  for (const t of Object.keys(NODES)) if (!['exit', 'plant', 'box'].includes(t)) log.d.items[t] = [12345, 120];
  log.d.lengths = Array(12).fill(1800); log.d.visits = 40; log.d.stops = { power: [30, 900], loop: [5, 100], hole: [3, 60] };
  const { url, whole } = mailLink(log.text(g));
  expect(decodeURIComponent(url)).toContain(whole ? log.text(g) : 'Paste the log here'); expect(url.length).toBeLessThanOrEqual(LONGEST);
});
