import { test } from 'vitest';
import { check } from './player';

test('expert player, seed 2', () => check('expert', 2), 60_000);
