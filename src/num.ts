// All number handling lives here. Numbers up to 1,000 digits are exact. Bigger ones keep only
// their size, as a tower of tens, which reaches far past a googolplex.

/** Digits a number can have and still be exact. */
export const EXACT = 1000;

/** 10^10^...^top, with `tens` tens. `top` is from 15 up to 10^15, so every size has one way to write it. */
export class Big {
  constructor(readonly tens: number, readonly top: number) {}
  toString() { return `T${this.tens}:${this.top}`; }
  /** Using + or < on a Big is always a mistake, so fail loudly instead of giving a wrong answer. */
  valueOf(): never { throw new Error('Use add, mul, gte and friends on numbers'); }
}
/** A bigint always has at most EXACT digits; anything larger is a Big. */
export type Num = bigint | Big;
export const isBig = (n: Num): n is Big => typeof n !== 'bigint';

// ---- Sizes: like Big, but tens can be 0 for ordinary numbers ----
type Size = { tens: number; top: number };
const TOP = 1e15, LOW = 15;
function tidy(tens: number, top: number): Size {
  while (top >= TOP) { top = Math.log10(top); tens++; }
  while (tens > 0 && top < LOW) { top = 10 ** top; tens--; }
  return { tens, top };
}
function size(n: Num): Size {
  if (isBig(n)) return n;
  const s = n.toString();
  return s.length <= 15 ? { tens: 0, top: Number(s) } : tidy(1, s.length - 1 + Math.log10(Number(s.slice(0, 17)) / 10 ** (Math.min(17, s.length) - 1)));
}
function fromSize({ tens, top }: Size): Num {
  if (tens === 0) return BigInt(Math.round(top));
  if (tens > 1 || top >= EXACT) return new Big(tens, top);
  const zeros = Math.floor(top); // small again after a subtraction: about 15 digits are right
  return (BigInt(Math.round(10 ** (top - zeros) * 1e15)) * 10n ** BigInt(zeros)) / 10n ** 15n;
}
const logOf = (a: Size): Size => (a.tens ? tidy(a.tens - 1, a.top) : { tens: 0, top: Math.log10(a.top) });
const tenTo = (a: Size): Size => tidy(a.tens + 1, a.top);
const order = (a: Size, b: Size) => a.tens - b.tens || a.top - b.top;
function plus(a: Size, b: Size): Size {
  if (order(a, b) < 0) [a, b] = [b, a];
  if (a.tens === 0) return tidy(0, a.top + b.top);
  if (a.tens > 1) return a; // the smaller one is too small to notice
  // Logs of small numbers can be below 0 here, which is nothing next to a.
  const small = b.tens ? b.top : b.top > 0 ? Math.log10(b.top) : -Infinity;
  return tidy(1, a.top + Math.log10(1 + 10 ** (small - a.top)));
}
const times = (a: Size, b: Size): Size => (a.tens || b.tens ? tenTo(plus(logOf(a), logOf(b))) : tidy(0, a.top * b.top));

// ---- Arithmetic ----
const LIMIT = 10n ** BigInt(EXACT);
/** Any whole number, made a Big if it has too many digits. */
export const num = (n: bigint): Num => (n < LIMIT ? n : fromSize(size(n)));
/** A tower of tens with something on top: tower(2, 100) is a googolplex. */
export const tower = (tens: number, top: number): Num => fromSize(tidy(tens, top));
export const cmp = (a: Num, b: Num): number => {
  if (!isBig(a) && !isBig(b)) return a < b ? -1 : a > b ? 1 : 0;
  return isBig(a) && isBig(b) ? order(a, b) : isBig(a) ? 1 : -1;
};
export const gte = (a: Num, b: Num) => cmp(a, b) >= 0;
export const gt = (a: Num, b: Num) => cmp(a, b) > 0;
export const add = (a: Num, b: Num): Num => (isBig(a) || isBig(b) ? fromSize(plus(size(a), size(b))) : num(a + b));
/** a - b, never below 0. */
export function sub(a: Num, b: Num): Num {
  if (!gt(a, b)) return 0n;
  if (!isBig(a)) return a - (b as bigint);
  if (a.tens > 1 || b === 0n) return a;
  const s = size(b), small = s.tens ? s.top : Math.log10(s.top);
  return fromSize(tidy(1, a.top + Math.log10(1 - 10 ** (small - a.top))));
}
export function mul(a: Num, b: Num): Num {
  if (a === 0n || b === 0n) return 0n;
  return isBig(a) || isBig(b) ? fromSize(times(size(a), size(b))) : num(a * b);
}
/** a divided by an ordinary number, rounded down. */
export function div(a: Num, b: bigint): Num {
  if (!isBig(a)) return a / b;
  return a.tens > 1 ? a : fromSize(tidy(1, a.top - Math.log10(Number(b))));
}
/** x to the power y. */
export function pow(x: Num, y: Num): Num {
  if (y === 0n) return 1n;
  if (x === 0n || x === 1n) return x;
  if (!isBig(x) && !isBig(y) && y < 4000n && (x.toString().length - 1) * Number(y) <= EXACT) return num(x ** y);
  return fromSize(tenTo(times(logOf(size(x)), size(y))));
}
export const pow10 = (zeros: number): Num => (zeros < EXACT ? 10n ** BigInt(zeros) : tower(1, zeros));
/** How many digits it has. */
export const digits = (n: Num): Num => (isBig(n) ? add(fromSize(logOf(n)), 1n) : BigInt(n.toString().length));
/** Reads what toString wrote. Throws if it isn't a number. */
export function parseNum(s: string): Num {
  const m = /^T(\d+):([\d.e+]+)$/.exec(s);
  if (!m) { const n = BigInt(s); if (n < 0n) throw new Error('Bad number'); return num(n); }
  const tens = Number(m[1]), top = Number(m[2]);
  if (!Number.isSafeInteger(tens) || !(top >= LOW && top < TOP)) throw new Error('Bad number');
  return tower(tens, top);
}

// ---- Names ----
const ONES = ['', 'un', 'duo', 'tre', 'quattuor', 'quin', 'sex', 'septen', 'octo', 'novem'];
const TENS = ['', 'decillion', 'vigintillion', 'trigintillion', 'quadragintillion', 'quinquagintillion',
  'sexagintillion', 'septuagintillion', 'octogintillion', 'nonagintillion'];
const SMALL = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion',
  'septillion', 'octillion', 'nonillion'];
const SHORT = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No'];
const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Name for 1000^group: 2 -> million, 3 -> billion ... 101 -> centillion. Empty if we have no name. */
export function groupName(group: number): string {
  if (group < SMALL.length) return SMALL[group];
  const n = group - 1;
  if (n === 100) return 'centillion';
  if (n > 100) return '';
  return ONES[n % 10] + TENS[Math.floor(n / 10)];
}

/** First three significant digits, rounded down, with `whole` digits before the point. */
function mantissa(s: string, whole: number): string {
  const head = s.slice(0, whole);
  const frac = s.slice(whole, Math.max(whole, 3)).replace(/0+$/, '');
  return frac ? `${head}.${frac}` : head;
}

export const superscript = (n: number) => String(n).replace(/\d/g, d => SUPER[+d]);
export const commas = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const GOOGOLPLEX = new Big(2, 100), GOOGOLPLEXIAN = new Big(3, 100);
/** How tall a stack of tens has to be to match it: 10^10^10 is 3 high. */
const height = (n: Big) => n.tens + (n.top >= 1e10 ? 2 : 1);
/** "10¹²³⁴", "10^(5 million)", "10^10^23", then "10↑↑7", which is a stack of 7 tens. */
function bigName(n: Big, say: (n: Num) => string): string {
  if (cmp(n, GOOGOLPLEX) === 0) return '1 googolplex';
  if (cmp(n, GOOGOLPLEXIAN) === 0) return '1 googolplexian';
  if (n.tens > 3) return `10↑↑${commas(BigInt(height(n)))}`;
  if (n.tens === 1 && n.top < 1e6) return `10${superscript(Math.floor(n.top))}`;
  const top = say(BigInt(Math.floor(n.top)));
  return '10^'.repeat(n.tens) + (top.includes(' ') ? `(${top})` : top);
}

/** Number plus its name: "12,345", "1.23 million", "4 googol". */
export function fmt(n: Num): string {
  if (isBig(n)) return bigName(n, fmt);
  const s = n.toString();
  const d = s.length;
  if (d <= 6) return commas(n);
  if (d >= 101 && d <= 103) return `${mantissa(s, d - 100)} googol`;
  const group = Math.floor((d - 1) / 3);
  const name = groupName(group);
  if (!name) return `${mantissa(s, 1)} × 10${superscript(d - 1)}`;
  return `${mantissa(s, d - group * 3)} ${name}`;
}

/** Compact form for belts and buttons: "1,234", "1.23M", "1.2×10³³". */
export function short(n: Num): string {
  if (isBig(n)) return bigName(n, short);
  const s = n.toString();
  const d = s.length;
  if (d <= 4) return commas(n);
  const group = Math.floor((d - 1) / 3);
  if (group < SHORT.length) return mantissa(s, d - group * 3) + SHORT[group];
  return `${mantissa(s.slice(0, 2), 1)}×10${superscript(d - 1)}`;
}

/** How far `now` is from one goal to the next, 0 to 1, measured in zeros so it always seems to move. */
export function progress(from: Num, now: Num, to: Num): number {
  let all = [from, now, to].map(size);
  do all = all.map(s => logOf(s.tens ? s : { tens: 0, top: Math.max(1, s.top) })); while (all[2].tens || all[2].top > 1e4);
  const [a, b, c] = all.map(s => (s.tens ? Infinity : s.top));
  return Math.max(0, Math.min(1, (b - a) / (c - a)));
}

/** Names worth celebrating, by digit count. Returns '' if n is under a thousand. */
export function milestone(n: Num): string {
  if (isBig(n)) {
    if (n.tens === 1) return `number with a ${groupName(Math.floor(Math.log10(n.top) / 3 + 1e-9))} digits`;
    if (cmp(n, GOOGOLPLEX) < 0) return n.top < 100 ? 'number too long to ever write down' : 'googolplex';
    return cmp(n, GOOGOLPLEXIAN) < 0 ? 'googolplex' : n.tens === 3 ? 'googolplexian' : `stack of ${commas(BigInt(height(n)))} tens`;
  }
  const d = n.toString().length;
  if (d >= 101 && d <= 103) return 'googol';
  return groupName(Math.floor((d - 1) / 3));
}

// ---- Primes, squares and digits. These need every digit, so only exact numbers can win. ----
function powMod(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n;
  for (b %= m; e > 0n; e >>= 1n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; }
  return r;
}
const PRIMES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
/** Miller-Rabin. Certain below 3 septillion; beyond that a wrong answer is vanishingly unlikely. */
export function isPrime(n: Num): boolean {
  if (isBig(n) || n < 2n) return false;
  for (const p of PRIMES) if (n % p === 0n) return n === p;
  let d = n - 1n, twos = 0;
  while (!(d & 1n)) { d >>= 1n; twos++; }
  return (n < 10n ** 24n ? PRIMES : PRIMES.slice(0, 5)).every(a => {
    let x = powMod(a, d, n);
    if (x === 1n || x === n - 1n) return true;
    for (let i = 1; i < twos; i++) { x = (x * x) % n; if (x === n - 1n) return true; }
    return false;
  });
}

export function isSquare(n: Num): boolean {
  if (isBig(n)) return false;
  if (n < 2n) return n >= 0n;
  let x = 10n ** BigInt(Math.ceil(n.toString().length / 2)); // at or above the root, so Newton's method walks down to it
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x * x === n; x = y; }
}

/** 12 and 34 make 1234. For giant numbers that is X with room made for Y's digits. */
export const concat = (a: Num, b: Num): Num =>
  (isBig(a) || isBig(b) ? add(mul(a, pow(10n, digits(b))), b) : num(BigInt(a.toString() + b.toString())));
/** 123 makes 123321. */
/** The digits the other way round. A number too big to have exact digits stays as it is. */
export const mirror = (n: Num): Num => (isBig(n) ? n : BigInt([...n.toString()].reverse().join('')));
