import { test } from 'vitest';
import { check } from './player';

test('expert player, seed 1', () => check('expert', 1), 60_000);
