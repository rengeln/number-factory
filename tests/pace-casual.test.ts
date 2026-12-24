import { test } from 'vitest';
import { check } from './player';

test.each([1, 2, 3])('casual player, seed %i', seed => check('casual', seed), 60_000);
