import { expect, test } from 'vitest';
import { Big, Num, add, cmp, concat, digits, div, fmt, groupName, gt, isPrime, isSquare, milestone, mirror, mul, num, parseNum, pow, pow10 as anyPow10, short, sub, tower } from '../src/num';

const pow10 = (zeros: number) => anyPow10(zeros) as bigint; // only used for exact numbers
const googolplex = tower(2, 100);

test('names', () => {
  expect(fmt(999_999n)).toBe('999,999');
  expect(fmt(1_234_567n)).toBe('1.23 million');
  expect(fmt(12_000_000_000n)).toBe('12 billion');
  expect(fmt(pow10(63))).toBe('1 vigintillion');
  expect(fmt(4n * pow10(100))).toBe('4 googol');
  expect(fmt(250n * pow10(100))).toBe('250 googol');
  expect(fmt(pow10(303))).toBe('1 centillion');
  expect(fmt(pow10(400))).toBe('1 × 10⁴⁰⁰');
  expect(groupName(11)).toBe('decillion');
  expect(groupName(12)).toBe('undecillion');
  expect(milestone(pow10(100))).toBe('googol');
  expect(milestone(999n)).toBe('');
});
test('every size has a sensible format', () => {
  for (let e = 0; e < 320; e++) {
    expect(fmt(pow10(e))).toMatch(/^1/);
    expect(fmt(pow10(e))).not.toMatch(/undefined|NaN/);
    expect(short(pow10(e) * 12n)).toMatch(/^1/);
  }
  expect(short(1234n)).toBe('1,234');
  expect(short(1_230_000n)).toBe('1.23M');
});
test('exponents', () => {
  expect(pow(2n, 10n)).toBe(1024n);
  expect(pow(9n, 0n)).toBe(1n);
  expect(pow(0n, 5n)).toBe(0n);
  expect(pow(1n, googolplex)).toBe(1n);
  expect(pow(10n, 999n)).toBe(pow10(999));
  expect(pow(10n, 1000n)).toEqual(tower(1, 1000));
  expect(pow(10n, pow10(100))).toEqual(googolplex);
  expect(fmt(pow(10n, googolplex))).toBe('1 googolplexian');
  expect((pow(2n, 100_000n) as Big).top).toBeCloseTo(30102.9996, 3);
});
test('giant arithmetic agrees with exact arithmetic just below the limit', () => {
  // The same sum done exactly, and done as sizes, must match.
  const near = (x: Num, exact: bigint) => { const s = exact.toString(); expect((x as Big).top).toBeCloseTo(s.length - 1 + Math.log10(Number(s.slice(0, 16)) / 1e15), 9); };
  const p = 7n * 10n ** 998n + 12345n, q = 3n * 10n ** 999n;
  near(mul(p, q), p * q);
  near(mul(mul(p, q), p), p * q * p);
  near(add(mul(p, q), mul(p, p)), p * q + p * p);
  near(sub(mul(p, q), mul(p, p)), p * q - p * p);
  near(div(mul(p, q), 1000n), (p * q) / 1000n);
  near(concat(p, q), BigInt(p.toString() + q.toString()));
  expect(mirror(q)).toBe(3n);
  expect(mirror(tower(2, 100))).toEqual(tower(2, 100)); // too big to have exact digits
  near(pow(p, 3n), p ** 3n);
  expect(sub(mul(p, q), mul(p, q))).toBe(0n);
  expect(sub(5n, 9n)).toBe(0n);
  expect(typeof sub(tower(1, 1000), num(9n * 10n ** 999n))).toBe('bigint'); // small enough to be exact again
});
test('giants are in order, survive saving, and never turn into nonsense', () => {
  const list: Num[] = [0n, 5n, pow10(999), tower(1, 1000), tower(1, 1e9), tower(2, 16), tower(2, 99), googolplex, mul(tower(3, 20), 2n), tower(3, 100), tower(4, 50), tower(1e6, 20)];
  list.forEach((x, i) => {
    expect(parseNum(x.toString())).toEqual(x);
    expect(fmt(x) + short(x) + milestone(x) + fmt(digits(x))).not.toMatch(/undefined|NaN|Infinity|T\d+:/);
    list.forEach((y, j) => {
      expect(Math.sign(cmp(x, y))).toBe(Math.sign(i - j));
      for (const z of [add(x, y), mul(x, y), pow(x, y), concat(x, y)]) expect(parseNum(z.toString())).toEqual(z);
      expect(gt(x, add(x, y))).toBe(false);
    });
  });
  for (const bad of ['T0:5', 'T2:3', 'T1:NaN', 'T1:1e99', '-5', 'x']) expect(() => parseNum(bad)).toThrow();
  expect(() => (googolplex as unknown as bigint) > 5n).toThrow(); // plain operators are refused
});
test('names of giants', () => {
  expect(fmt(tower(1, 1234))).toBe('10¹²³⁴');
  expect(fmt(tower(1, 5e6))).toBe('10^(5 million)');
  expect(short(tower(2, 23.7))).toBe('10^10^23');
  expect(fmt(googolplex)).toBe('1 googolplex');
  expect(fmt(tower(6, 20))).toBe('10↑↑7');
  expect(milestone(tower(1, 1000))).toBe('number with a thousand digits');
  expect(milestone(tower(1, 3e6))).toBe('number with a million digits');
  expect(milestone(googolplex)).toBe('googolplex');
  expect(milestone(tower(3, 100))).toBe('googolplexian');
  expect(milestone(tower(6, 20))).toBe('stack of 7 tens');
  expect(fmt(digits(googolplex))).toBe('1 googol');
});
test('primes', () => {
  const small = [...Array(60).keys()].filter(n => isPrime(BigInt(n)));
  expect(small).toEqual([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59]);
  expect(isPrime(41n * 43n)).toBe(false);
  expect(isPrime(561n)).toBe(false); // looks prime to weaker tests
  expect(isPrime(2n ** 127n - 1n)).toBe(true);
  expect(isPrime(2n ** 129n - 1n)).toBe(false);
});
test('squares and digits', () => {
  expect([...Array(40).keys()].filter(n => isSquare(BigInt(n)))).toEqual([0, 1, 4, 9, 16, 25, 36]);
  expect(isSquare(pow10(200))).toBe(true);
  expect(isSquare(pow10(200) + 1n)).toBe(false);
  expect(concat(12n, 34n)).toBe(1234n);
  expect(concat(5n, 0n)).toBe(50n);
  expect([mirror(123n), mirror(120n), mirror(7n)]).toEqual([321n, 21n, 7n]);
  expect([0n, 9n, 10n, pow10(50)].map(digits)).toEqual([1n, 1n, 2n, 51n]);
  expect([isPrime(googolplex), isSquare(googolplex)]).toEqual([false, false]);
});
