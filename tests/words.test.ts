import { expect, test } from 'vitest';
import { ACHIEVEMENTS } from '../src/achievements';
import { NODES, NodeType, UPGRADES, Up, aboutOf, upgradeAbout } from '../src/defs';

const up = (ups: Record<string, number>) => (id: string) => ups[id] ?? 0;
const say = (id: string, ups: Record<string, number> = {}, more = 1) => upgradeAbout(UPGRADES.find(u => u.id === id)!, (ups[id] ?? 0) + more - 1, up(ups));

test('upgrades say what there is now and what it will be', () => {
  expect(say('generator.val', { 'generator.val': 3 })).toBe('Generators make 8 ➜ 16');
  expect(say('generator.val', { 'generator.val': 3 }, 10)).toBe('Generators make 8 ➜ 8,192');
  expect(say('round.val')).toBe('Round Ups go to the 5 ➜ 10 times table');
  expect(say('inc.cheap')).toBe('Incrementers cost 2 times less than at first');
  expect(say('inc.cheap', { 'inc.cheap': 1 })).toBe('Incrementers cost 2 ➜ 3 times less than at first');
  expect(say('land', { land: 4 })).toBe('New land costs 5 ➜ 6 times less than at first');
  expect(say('crit.chance')).toBe('Each ⏱ has a 10% chance to set off extra ⏱');
  expect(say('away')).toBe('Your factory makes 1% ➜ 10% as much while you are away');
  expect(say('crit.bonus')).toBe('A critical fires 2 ➜ 3 ⏱ in a row');
  expect(say('crit.bonus', { 'crit.bonus': 48 }, 0)).toBe('A critical fires 50 ⏱ in a row'); // all bought
});

test('what a piece says about itself is what it does', () => {
  const about = (type: NodeType, ups: Record<string, number> = {}) => aboutOf(type, up(ups)), make = (type: NodeType, ...got: bigint[]) => (NODES[type].make as (g: bigint[], u: Up) => { val: unknown })(got, up({})).val;
  expect(about('round')).toBe('Rounds up to the 5 times table: 7 makes 10, 10 stays 10');
  expect([make('round', 7n), make('round', 10n)]).toEqual([10n, 10n]);
  expect(about('round', { 'round.val': 8 })).toBe('Rounds up to the 2,000 times table');
  expect(about('expo')).toBe('Multiplies Y copies of X: 2 and 5 make 2×2×2×2×2');
  expect(make('expo', 2n, 5n)).toBe(32n);
  expect(about('expo', { 'expo.ten': 1, 'expo.twice': 1 })).toBe('Multiplies Y copies of X. X gets 10 times bigger first. Y is doubled first');
});

test('nothing is too long for somebody still learning to read', () => {
  const all = [...ACHIEVEMENTS.map(a => a.about), ...UPGRADES.map(u => upgradeAbout(u, 0, up({}))), ...(Object.keys(NODES) as NodeType[]).map(t => aboutOf(t, up({})))];
  expect(all.filter(t => t.split(' ').length > 20)).toEqual([]);
});
