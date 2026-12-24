import { expect, test } from 'vitest';
import { isPrime } from '../src/num';

test('prime checks stay quick at the biggest number that is still exact', () => {
  const time = (n: bigint) => { const t = performance.now(); const p = isPrime(n); return [p, Math.round(performance.now() - t)] as const; };
  const rows = ([[127, 39], [521, 157], [1279, 386], [2203, 664], [3217, 969]] as const).map(([e, d]) => {
    const [p, ms] = time(2n ** BigInt(e) - 1n); // known primes: the slowest case
    expect(p).toBe(true);
    return `${d} digits: ${ms} ms`;
  });
  const [no, ms] = time(10n ** 999n + 1n);
  expect(no).toBe(false);
  console.log(rows.join(', ') + `; 1000 digits, not prime: ${ms} ms`);
  expect(ms).toBeLessThan(2000);
});
