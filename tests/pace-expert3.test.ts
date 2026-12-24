import { test } from 'vitest';
import { check } from './player';

test('expert player, seed 3', () => check('expert', 3), 60_000);
