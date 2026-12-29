// Factory rules. Knows nothing about drawing or the page.
import {
  Basic, CHUNK, COINS, E, S, Feature, THINGS, MIDDLE, N, NODES, NodeType, Rule, STEP, Special, TRACK, UPGRADES, UpgradeDef, W, distance, featureAt, goalFor, winsFor,
  BOX_COINS, awayShare, chestCoins, insOf, isBasic, isSpecial, critChance, critGap, critPulses, landLess, landPrice, levelOf, outsOf, piecePrice, plantNeed, plantPower, powerOf, nextPrize, packOf, wanted, opens, puzzleAt, puzzleNumber, pulseSeconds,
} from './defs';
import { ACHIEVEMENTS, Facts, coinsFor, doneBy } from './achievements';
import { Num, add, cmp, div, gt, gte, mul, sub } from './num';

export interface GNode {
  id: number; type: NodeType; cx: number; cy: number;
  /** Quarter turns clockwise, 0 to 3. */
  rot: number;
  /** What it cost, given back when removed. */
  spent: Num;
  // Worked out by solve():
  /** Sides with ways in and out, after turning. */
  ins: number[];
  outs: number[];
  /** Number arriving at each way in, or null. */
  got: (Num | null)[];
  /** Number leaving through every way out, or null. For the Exit and Power Plants, the sum arriving. */
  made: Num | null;
  /** Piece each way out feeds, or null. */
  feeds: (number | null)[];
  /** Its number gets to the Exit, a Power Plant or a puzzle box, on its own or as part of a bigger one. */
  useful: boolean;
  /** An Entangler whose number counts towards what they all make. */
  shares?: boolean;
  /** Part of a loop, or on the way from one Entangler into another, which makes a black hole. */
  stuck?: boolean;
  /** A Pass-Thru touching too much, or two ways in or two ways out. */
  jam?: boolean;
  /** A Power Plant fed by a Supercharger. */
  boost?: boolean;
  /** Name of its trick, if it worked. */
  trick?: string;
  /** Power used, or for a Power Plant, power given. */
  power: number;
  /** Puzzle boxes: which puzzle, then either the kind of number it wants, or one way to make the exact number it wants. And the last number tried. */
  puzzle?: number;
  rule?: Rule;
  recipe?: string;
  want?: Num;
  /** It must be at least this, and no more than this. */
  least?: Num;
  most?: Num;
  tried?: Num;
}
/** What came out of a box: an upgrade's id, or a special piece. */
export type Prize = { upgrade: string; coins?: number } | { piece: Basic } | { special: Special } | { coins: number };
export type GameEvent =
  | { kind: 'score'; node: number; side: number; val: Num }
  | { kind: 'trick'; node: number; text: string }
  | { kind: 'critical'; node: number; nth: number; of: number }
  | { kind: 'hole' }
  | { kind: 'beat' }
  | { kind: 'wrong'; node: number; val: Num }
  | { kind: 'open'; cx: number; cy: number; prize: Prize };

/** Levels are bought in bunches once they cost under a thousandth of the total, so there is never a long row of taps. */
const TINY = 1000n, BUNCH = 100;
const MAX_AWAY = 8 * 3600;
const fixed = (n: GNode) => n.type === 'exit' || n.type === 'plant' || n.type === 'box';

export class Game {
  owner = '';
  total: Num = 0n;
  peak: Num = 0n;
  /** Every star ever earned, spent or not. */
  earned: Num = 0n;
  biggest: Num = 0n;
  /** The most ever made in one pulse. Colours and music follow it. */
  best: Num = 0n;
  /** How much of TRACK has been won, and what a pulse must make to win the next thing. */
  won = 0;
  goal: Num = goalFor(0, 0n);
  nodes = new Map<number, GNode>();
  chunks = new Set<string>();
  ups: Record<string, number> = {};
  /** Upgrades being saved up for, in the order they were picked. */
  wish = new Set<string>();
  /** Every special piece found so far, in order. */
  found: Special[] = [];
  /** Special pieces from the Shop. Kept apart from `found`, which decides what the next chest holds. */
  bought: Special[] = [];
  /** Achievements earned, and coins spent in the Shop. */
  got = new Set<string>();
  spent = 0;
  /** Coins from chests and boxes, and how many chests held coins. */
  treasure = 0;
  purses = 0;
  /** Counts that only go up, for achievements. */
  stats: Record<string, number> = {};
  /** The last number a pulse made that was checked for achievements. */
  private seen: Num = 0n;
  /** Puzzle boxes opened. */
  opened = 0;
  nextId = 1;
  /** From 0 to 1. Decides which pulses are critical. */
  luck = Math.random;
  events: GameEvent[] = [];
  /** Seconds since the last pulse. */
  beat = 0;
  /** A critical under way: how many pulses it fires, and how many have gone. */
  burst: { of: number; gone: number } | null = null;
  // Worked out by solve():
  /** What each pulse adds to the total when running. */
  gain: Num = 0n;
  supply = 0;
  /** Power Plants getting enough. */
  working = 0;
  demand = 0;
  running = true;
  /** One Entangler feeds another, so everything has stopped. */
  hole = false;
  /** Numbers go round in a circle somewhere, so everything has stopped. */
  loop = false;

  /** The seed decides where Power Plants, chests and puzzle boxes are, and the puzzles. */
  constructor(public seed: number) { this.claim(0, 0); }

  static fresh(seed = Math.floor(Math.random() * 1e6)): Game {
    const g = new Game(seed);
    g.spawn('generator', 0, 1, 0n, N); // facing the wrong way: turning it is the first lesson
    g.solve();
    return g;
  }

  /** Take land without paying, and put its building on it. */
  claim(x: number, y: number) {
    if (this.chunks.has(`${x},${y}`)) return;
    this.chunks.add(`${x},${y}`);
    const what = this.feature(x, y), type = x === 0 && y === 0 ? 'exit' : what === 'chest' ? null : what;
    if (!type) return;
    const n = this.spawn(type, x * CHUNK + MIDDLE, y * CHUNK + MIDDLE);
    if (type === 'box') this.setPuzzle(n, this.opened + this.count('box') - 1);
  }

  setPuzzle(n: GNode, puzzle: number) { n.puzzle = puzzle; n.rule = n.recipe = n.want = n.least = n.most = undefined; Object.assign(n, puzzleAt(this.seed, puzzle)); }

  /** Adds a piece without paying or checking. Call solve() afterwards. */
  spawn(type: NodeType, cx: number, cy: number, spent: Num = 0n, rot = 0): GNode {
    const n: GNode = { id: this.nextId++, type, cx, cy, rot, spent, ins: [], outs: [], got: [], made: null, feeds: [], useful: false, power: 0 };
    this.nodes.set(n.id, n);
    return n;
  }

  up = (id: string) => this.ups[id] ?? 0;
  feature(x: number, y: number): Feature { return featureAt(this.seed, x, y); }
  count(type: NodeType) { let c = 0; for (const n of this.nodes.values()) if (n.type === type) c++; return c; }
  nodeAt(cx: number, cy: number) { for (const n of this.nodes.values()) if (n.cx === cx && n.cy === cy) return n; return undefined; }
  hasLand(cx: number, cy: number) { return this.chunks.has(`${Math.floor(cx / CHUNK)},${Math.floor(cy / CHUNK)}`); }
  isFree(cx: number, cy: number) { return this.hasLand(cx, cy) && !this.nodeAt(cx, cy); }
  isFixed(id: number) { const n = this.nodes.get(id); return !n || fixed(n); }
  get interval() { return pulseSeconds(this.up); }
  /** How far a building is from the Exit, in land pieces. */
  plantDistance(n: GNode) { return distance(Math.floor(n.cx / CHUNK), Math.floor(n.cy / CHUNK)); }

  /** Power a plant gives, or would if it got enough. However many Superchargers feed it, it only doubles once. */
  plantGives(n: GNode) { return plantPower(this.plantDistance(n), this.up) * (n.boost ? 2 : 1); }
  /** Power a piece needs. */
  watts(type: NodeType) { return powerOf(type); }
  /** Land comes in whole pieces, 3 squares wide. */
  wholeLand = true;
  /** The building in the middle of it all, with the ⏱ round it. */
  heart: NodeType = 'exit';
  /** Why a piece can't go somewhere that isn't land. */
  noLand = 'You need to buy that land first';
  /** The corners of everything to show, in squares, with some room around it. */
  bounds(): [number, number, number, number] {
    const at = [...this.chunks].map(c => c.split(',').map(Number)), xs = at.map(c => c[0]), ys = at.map(c => c[1]);
    return [Math.min(...xs) - 0.75, Math.min(...ys) - 0.75, Math.max(...xs) + 1.75, Math.max(...ys) + 1.75].map(v => v * CHUNK) as [number, number, number, number];
  }
  /** Not enough power. */
  get short() { return this.demand > this.supply; }

  /** Making a black hole changes Entanglers for good. */
  protected keepsHoles = true;

  // ---- Special pieces ----
  /** Special pieces found but not on the floor. */
  spare(type: NodeType) { return [...this.found, ...this.bought].filter(t => t === type).length - this.count(type); }

  // ---- Achievements and the Shop ----
  private note(id: string) { this.stats[id] = (this.stats[id] ?? 0) + 1; }
  get coins() { return coinsFor(this.got) + this.treasure - this.spent; }
  /** Look for anything newly earned. Exact numbers only count when a pulse makes them. */
  check(pulse = false) {
    const facts = new Facts(this), n = this.gain, fresh = pulse && typeof n === 'bigint' && n > 0n && n !== this.seen, digits = fresh ? n.toString() : '';
    if (pulse) this.seen = n;
    for (const a of ACHIEVEMENTS) if (!this.got.has(a.id) && (a.num ? fresh && a.num(n as bigint, digits) : doneBy(a, facts))) this.got.add(a.id);
  }
  /** Coins for a special piece or an object. */
  shopPrice(id: string) { return isSpecial(id as NodeType) ? COINS[id as Special] * (1 + this.bought.filter(t => t === id).length / packOf(id as Special)) : THINGS.find(u => u.id === id)!.coins!; }
  /** A special piece is only for sale once a chest has held one, and some objects only later in the game. Whatever was bought stays on show. */
  inShop(id: string) {
    if (isSpecial(id as NodeType)) return this.isUnlocked(id as NodeType);
    const later = THINGS.find(u => u.id === id)?.later;
    return !later || this.up(id) > 0 || this.isUnlocked(later);
  }
  /** Every special piece can be bought again and again, but objects from the Shop only once. */
  canShop(id: string) { return this.inShop(id) && this.coins >= this.shopPrice(id) && !this.up(id); }
  /** Coins never come back. */
  shop(id: string): boolean {
    if (!this.canShop(id)) return false;
    this.spent += this.shopPrice(id);
    if (isSpecial(id as NodeType)) this.bought.push(...Array<Special>(packOf(id as Special)).fill(id as Special));
    else { this.ups[id] = 1; this.solve(); }
    this.check();
    return true;
  }

  private pay(price: Num): boolean {
    if (!gte(this.total, price)) return false;
    this.total = sub(this.total, price);
    return true;
  }

  // ---- Building ----
  isUnlocked(type: NodeType) {
    if (isSpecial(type)) return this.found.includes(type) || this.bought.includes(type);
    if (type === 'pass') return this.up('pass') > 0; // out of a chest
    return isBasic(type) && this.won >= winsFor(type);
  }
  priceOf(type: Basic) { return piecePrice(type, this.count(type), this.up); }

  build(type: NodeType, cx: number, cy: number, rot = 0): GNode | null {
    if (!this.isUnlocked(type) || !this.isFree(cx, cy)) return null;
    let price: Num = 0n;
    if (isBasic(type)) price = this.priceOf(type);
    else if (!isSpecial(type) || this.spare(type) < 1) return null;
    if (!this.pay(price)) return null;
    const n = this.spawn(type, cx, cy, price, type === 'pass' ? 0 : rot);
    this.solve();
    return n;
  }

  /** Move to another square, swapping if it is taken. Buildings never move. */
  move(id: number, cx: number, cy: number): boolean {
    const n = this.nodes.get(id), other = this.nodeAt(cx, cy);
    if (!n || fixed(n) || (other && fixed(other)) || !this.hasLand(cx, cy)) return false;
    if (other) { other.cx = n.cx; other.cy = n.cy; }
    n.cx = cx; n.cy = cy;
    this.note('moves');
    this.solve();
    return true;
  }

  rotate(id: number): boolean {
    const n = this.nodes.get(id);
    if (!n || fixed(n) || n.type === 'pass') return false; // a Pass-Thru finds its own way
    n.rot = (n.rot + 1) % 4;
    this.note('turns');
    this.solve();
    return true;
  }

  remove(id: number): boolean {
    const n = this.nodes.get(id);
    if (!n || fixed(n)) return false;
    this.nodes.delete(id);
    this.total = add(this.total, n.spent);
    this.solve();
    return true;
  }

  /** Every piece that can be taken away. */
  get pieces() { return [...this.nodes.values()].filter(n => !fixed(n)); }
  /** Take every piece off the floor, for everything that was paid for them. */
  clear(): Num {
    const all = this.pieces, back = all.reduce((sum, n) => add(sum, n.spent), 0n as Num);
    for (const n of all) this.nodes.delete(n.id);
    this.total = add(this.total, back);
    this.solve();
    return back;
  }

  // ---- Upgrades and land ----
  /** What stops the next one being bought, however rich you are: a level to reach, or a box to open. */
  blocked(u: UpgradeDef, bought = this.up(u.id)): { level: number } | 'box' | null {
    if (u.boxed) return 'box';
    const level = u.level?.(bought) ?? 0;
    return level > levelOf(u.group, this.up) ? { level } : null;
  }
  /** Is it for sale yet? Upgrades to pieces are won one at a time, like pieces. The rest take a number of stars earned. */
  onSale(u: UpgradeDef) { return !!u.boxed || (this.won >= winsFor(u.id) && (!u.from || this.up(u.from) > 0) && (!u.after || this.up(u.id) > 0 || gte(this.earned, u.after))); }
  canSeeUpgrade(id: string) { const u = UPGRADES.find(x => x.id === id)!; return this.onSale(u) && (!isBasic(u.group as NodeType) || this.isUnlocked(u.group as NodeType)) && !this.blocked(u); }

  /** How many levels one tap buys, and what they cost together. */
  offer(u: UpgradeDef): { levels: number; cost: Num } {
    const have = this.up(u.id), small = div(this.total, TINY);
    let levels = 1, cost = u.price(have);
    if (u.max === Infinity) for (; levels < BUNCH && !this.blocked(u, have + levels); levels++) {
      const next = u.price(have + levels);
      if (gt(next, small)) break;
      cost = add(cost, next);
    }
    return { levels, cost };
  }

  canBuy(id: string): boolean {
    const u = UPGRADES.find(x => x.id === id);
    return !!u && this.up(id) < u.max && this.canSeeUpgrade(id) && gte(this.total, u.price(this.up(id)));
  }

  /** Returns how many levels were bought: 0 if it can't be. */
  buyUpgrade(id: string): number {
    if (!this.canBuy(id)) return 0;
    const { levels, cost } = this.offer(UPGRADES.find(x => x.id === id)!);
    this.pay(cost);
    this.ups[id] = this.up(id) + levels;
    if (this.wish.delete(id)) this.note('wishes');
    this.solve();
    return levels;
  }

  chunkPrice(x: number, y: number) {
    const d = distance(x, y);
    let bought = 0;
    for (const c of this.chunks) { const [a, b] = c.split(',').map(Number); if (distance(a, b) === d) bought++; }
    return landPrice(d, bought, landLess(this.up));
  }

  /** Locked chunks that touch land you own. */
  frontier(): [number, number][] {
    const found = new Map<string, [number, number]>();
    for (const key of this.chunks) {
      const [x, y] = key.split(',').map(Number);
      for (const [dx, dy] of STEP) {
        const k = `${x + dx},${y + dy}`;
        if (!this.chunks.has(k)) found.set(k, [x + dx, y + dy]);
      }
    }
    return [...found.values()];
  }

  /** Returns false if it can't be bought, otherwise what was in the chest, if there was one. */
  buyChunk(x: number, y: number): false | { found: Prize | null } {
    if (!this.frontier().some(c => c[0] === x && c[1] === y) || !this.pay(this.chunkPrice(x, y))) return false;
    this.claim(x, y);
    const found = this.feature(x, y) === 'chest' ? this.award('chest') : null;
    this.solve();
    return { found };
  }

  /** Gives what is in a chest or box. Call solve() afterwards. */
  award(from: 'chest' | 'box'): Prize {
    const id = nextPrize(from, this.seed, this.up, this.found, this.purses);
    if (id === 'coins') { const coins = chestCoins(this.purses++); this.treasure += coins; return { coins }; }
    if (isBasic(id as NodeType)) { this.ups[id] = 1; return { piece: id as Basic }; }
    if (!isSpecial(id as NodeType)) { this.ups[id] = this.up(id) + 1; if (from === 'chest') return { upgrade: id }; this.treasure += BOX_COINS; return { upgrade: id, coins: BOX_COINS }; }
    const special = id as Special;
    this.found.push(...Array<Special>(packOf(special)).fill(special));
    return { special };
  }

  // ---- Puzzle boxes ----
  /** A box opens when exactly the number it wants arrives, or any number of the right kind. It gives its prize and is gone. Anything else does nothing, however long you wait. */
  private tryBoxes() {
    for (const n of [...this.nodes.values()]) {
      if (n.type !== 'box') continue;
      if (!opens(n, n.made!)) {
        if (n.made && (n.tried === undefined || cmp(n.made, n.tried) !== 0)) this.events.push({ kind: 'wrong', node: n.id, val: n.made });
        n.tried = n.made!;
        continue;
      }
      this.nodes.delete(n.id);
      this.opened++;
      this.events.push({ kind: 'open', cx: n.cx, cy: n.cy, prize: this.award('box') });
      this.solve();
    }
  }

  // ---- Working out every number at once ----
  /** Recalculate the whole factory. Runs after every change. */
  solve() {
    const at = new Map<string, GNode>();
    for (const n of this.nodes.values()) {
      const turn = (s: number) => (s + n.rot) % 4;
      at.set(`${n.cx},${n.cy}`, n);
      n.ins = insOf(n.type, this.up).map(turn);
      n.outs = outsOf(n.type, this.up).map(turn);
      n.got = n.ins.map(() => null);
      n.feeds = n.outs.map(() => null);
      if (n.recipe) Object.assign(n, wanted(puzzleNumber(n.recipe, this.up)));
      n.made = null; n.useful = fixed(n); n.trick = undefined; n.power = 0; n.shares = n.stuck = n.boost = n.jam = false;
    }
    this.lay(at);
    // A way out feeds the piece it faces, if that piece has a way in on the touching side.
    const source = new Map<string, GNode>();
    for (const n of this.nodes.values()) n.outs.forEach((side, i) => {
      const next = at.get(`${n.cx + STEP[side][0]},${n.cy + STEP[side][1]}`);
      const port = next ? next.ins.indexOf((side + W) % 4) : -1;
      if (!next || port < 0) return;
      n.feeds[i] = next.id;
      source.set(`${next.id}.${port}`, n);
    });
    this.loop = this.findLoops();
    const seen = new Set<number>();
    const visit = (n: GNode) => {
      if (seen.has(n.id)) return;
      seen.add(n.id);
      n.got = n.got.map((_, port) => {
        const s = source.get(`${n.id}.${port}`);
        if (!s) return null;
        visit(s);
        return s.made;
      });
      if (fixed(n)) { n.made = n.got.reduce<Num>((a, v) => add(a, v ?? 0n), 0n); return; }
      if (n.stuck) return; // it would be waiting for itself
      if (n.type === 'entangler') return; // worked out already, all together
      // Bought ways in are optional: enough numbers is enough, whichever sides they use.
      const here = n.got.filter((v): v is Num => v !== null);
      if (here.length < NODES[n.type].ins.length) return;
      const r = NODES[n.type].make(here, this.up);
      n.made = r.val;
      n.trick = r.trick;
    };
    // Every Entangler makes the same number, from what goes into all of them, so they come first. If one feeds another, by
    // any route, the answer would have to include itself: that is a black hole, and nothing comes out.
    const tied = [...this.nodes.values()].filter(n => n.type === 'entangler'), after = new Set<GNode>(), next = [...tied];
    for (let n = next.pop(); n; n = next.pop()) for (const f of n.feeds) { const to = f === null ? undefined : this.nodes.get(f)!; if (to && !after.has(to)) { after.add(to); next.push(to); } }
    const back = tied.filter(n => after.has(n)), walked = new Set<GNode>();
    this.hole = back.length > 0;
    for (let n = back.pop(); n; n = back.pop()) {
      if (walked.has(n) || !(after.has(n) || n.type === 'entangler')) continue;
      walked.add(n); n.stuck = true;
      n.ins.forEach((_, port) => { const s = source.get(`${n!.id}.${port}`); if (s) back.push(s); });
    }
    if (!this.hole) for (const n of tied) { visit(n); n.shares = n.got[0] !== null; }
    const shared = tied.filter(n => n.shares);
    if (shared.length) { const { val } = NODES.entangler.make(shared.map(n => n.got[0]!), this.up); for (const n of tied) n.made = val; }
    this.gain = 0n;
    this.supply = this.working = 0;
    this.demand = 0;
    for (const n of this.nodes.values()) {
      visit(n);
      if (n.type === 'exit') this.gain = n.made!;
      else if (n.type === 'plant') {
        const d = this.plantDistance(n);
        n.boost = n.got.some((v, port) => !!v && source.get(`${n.id}.${port}`)!.type === 'charger');
        n.power = gte(n.made!, plantNeed(d, this.up)) ? this.plantGives(n) : 0;
        this.supply += n.power;
        if (n.power) this.working++;
      } else this.demand += n.power = this.watts(n.type); // needed even while waiting for numbers
    }
    // Back from each building to everything that helps feed it. A piece still waiting for a number passes nothing on.
    const ahead = [...this.nodes.values()].filter(fixed);
    const use = (s: GNode) => { if (!s.useful) { s.useful = true; ahead.push(s); } };
    for (let n = ahead.pop(); n; n = ahead.pop()) {
      if (n.type === 'entangler') shared.forEach(use);
      n.ins.forEach((_, port) => { const s = source.get(`${n!.id}.${port}`); if (s && s.made !== null) use(s); });
    }
    this.running = !this.hole && !this.loop && !this.short;
    if (this.hole && !this.up('hole') && this.keepsHoles) { this.ups.hole = 1; this.events.push({ kind: 'hole' }); } // the first one is kept, and from then on Entanglers multiply
  }

  /** Works out which way every Pass-Thru goes. It needs exactly one way out and one way in next to it. Several in a row are one pipe, and one bad join jams all of it. */
  private lay(at: Map<string, GNode>) {
    const passes = [...this.nodes.values()].filter(n => n.type === 'pass'), done = new Set<GNode>();
    const beside = (n: GNode, side: number) => at.get(`${n.cx + STEP[side][0]},${n.cy + STEP[side][1]}`);
    for (const n of passes) { n.ins = []; n.outs = []; n.got = []; n.feeds = []; }
    for (const first of passes) {
      if (done.has(first)) continue;
      const pipe = [first], joins = new Map<GNode, number[]>();
      let from: [GNode, number][] = [], to = 0;
      done.add(first);
      for (const n of pipe) {
        const sides: number[] = [];
        for (const side of [E, S, W, N]) {
          const next = beside(n, side), back = (side + W) % 4;
          if (!next) continue;
          if (next.type === 'pass') { sides.push(side); if (!done.has(next)) { done.add(next); pipe.push(next); } }
          else if (next.outs.includes(back)) { sides.push(side); from.push([n, side]); }
          else if (next.ins.includes(back)) { sides.push(side); to++; }
        }
        joins.set(n, sides);
      }
      if (from.length > 1 || to > 1 || pipe.some(n => joins.get(n)!.length > 2) || (pipe.length > 2 && !from.length && !to && pipe.every(n => joins.get(n)!.length === 2))) { for (const n of pipe) n.jam = true; continue; }
      if (!from.length || !to || pipe.some(n => joins.get(n)!.length < 2)) continue; // not finished yet
      for (let [n, side] = from[0]; ;) {
        const out = joins.get(n)!.find(s => s !== side)!, next = beside(n, out)!;
        n.ins = [side]; n.outs = [out]; n.got = [null]; n.feeds = [null];
        if (next.type !== 'pass') break;
        n = next; side = (out + W) % 4;
      }
    }
  }

  /** Marks every piece that feeds itself, by any route. No order of working them out would be the right one, so a loop stops the factory. */
  private findLoops(): boolean {
    // Take away pieces that nothing feeds, over and over. Without loops that is all of them.
    const left = new Set(this.nodes.values()), fed = new Map<GNode, number>(), ahead = (n: GNode) => n.feeds.flatMap(f => (f === null ? [] : [this.nodes.get(f)!]));
    for (const n of left) for (const to of ahead(n)) fed.set(to, (fed.get(to) ?? 0) + 1);
    const free = [...left].filter(n => !fed.get(n));
    for (let n = free.pop(); n; n = free.pop()) { left.delete(n); for (const to of ahead(n)) { fed.set(to, fed.get(to)! - 1); if (!fed.get(to)) free.push(to); } }
    // What is left is in a loop, or fed by one.
    for (const n of left) {
      const seen = new Set<GNode>(), next = ahead(n);
      for (let to = next.pop(); to && !n.stuck; to = next.pop()) { if (to === n) n.stuck = true; else if (!seen.has(to)) { seen.add(to); next.push(...ahead(to)); } }
    }
    return left.size > 0;
  }

  // ---- Running ----
  step(dt: number) {
    if (!this.running) { this.beat = 0; return; }
    this.beat += dt;
    for (;;) {
      const b = this.burst, wait = b ? critGap(b.gone) : this.interval; // the ⏱ rests during a critical
      if (this.beat < wait) return;
      this.beat -= wait;
      if (b) { b.gone++; if (b.gone >= b.of) this.burst = null; }
      this.pulse(b);
    }
  }

  /** One pulse. A critical one starts a burst of more, and those are never critical themselves. */
  private pulse(burst: Game['burst'] = null) {
    if (!burst && this.gain !== 0n && this.luck() < critChance(this.up)) { this.burst = burst = { of: critPulses(this.up), gone: 1 }; this.note('criticals'); }
    else if (!burst) this.burst = null;
    this.earn(this.gain);
    if (gt(this.gain, this.best)) this.best = this.gain;
    if (this.won < TRACK.length && gte(this.gain, this.goal)) { this.won++; this.goal = goalFor(this.won, this.best); }
    for (const n of this.nodes.values()) {
      if (n.type === 'exit') n.got.forEach((val, i) => {
        if (val === null) return;
        if (gt(val, this.biggest)) this.biggest = val;
        this.events.push({ kind: 'score', node: n.id, side: n.ins[i], val });
      });
      if (burst && n.type === 'exit') this.events.push({ kind: 'critical', node: n.id, nth: burst.gone, of: burst.of });
      if (fixed(n) || n.made === null) continue;
      if (n.trick) this.events.push({ kind: 'trick', node: n.id, text: n.trick });
    }
    if (!burst || burst.gone === 1) this.note('pulses'); // times round, so the extra ones don't count
    this.check(true);
    this.tryBoxes(); // last, because an open box changes the factory
  }

  private earn(v: Num) { this.total = add(this.total, v); this.earned = add(this.earned, v); if (gt(this.total, this.peak)) this.peak = this.total; }

  /** Pays part of what was missed while the game was closed or hidden. */
  collectAway(seconds: number): Num {
    if (!this.running) return 0n;
    // Criticals come as often as they do on average, and take their time.
    const chance = critChance(this.up), more = critPulses(this.up) - 1;
    let long = 0;
    for (let i = 1; i <= more; i++) long += critGap(i);
    const rounds = Math.max(0, Math.min(seconds, MAX_AWAY)) / (this.interval + chance * long), pulses = BigInt(Math.floor(rounds * (1 + chance * more) + 1e-9));
    const got = div(mul(this.gain, pulses * BigInt(Math.round(1000 * awayShare(this.up))) * (this.up('away.bear') ? 2n : 1n)), 1000n);
    this.earn(got);
    if (pulses) this.tryBoxes();
    return got;
  }
}
