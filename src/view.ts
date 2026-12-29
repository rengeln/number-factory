// Draws the factory floor and turns touches into moves, turns and taps.
import { Basic, CHUNK, NODES, NodeType, STEP, Special, insOf, labelOf, outsOf, plantNeed, RULES, Wish } from './defs';
import { GameEvent, Game, GNode, Prize } from './game';
import { ERAS, Painter } from './eras';
import { Num, cmp, commas, gte, short, sub, mul } from './num';
import { sound } from './sound';

export type Selection = { kind: 'node'; id: number } | { kind: 'land'; x: number; y: number } | null;
/** Which numbers show between pieces: all, only on circuits that reach a building, or none. */
export type Tags = 'all' | 'some' | 'none';
export interface ViewHooks {
  toast(text: string): void;
  selected(): void;
  /** Called when a machine from the shelf is put down on a cell. */
  place(type: Basic | Special, cx: number, cy: number): void;
  /** A puzzle box burst open. */
  opened(prize: Prize): void;
  /** The Exit, a Power Plant or a puzzle box was tapped. */
  inspect(n: GNode): void;
}

/** A puzzle number with every digit, unless it is too long to read. */
export const exact = (v: Num) => (typeof v === 'bigint' && v < 10n ** 24n ? commas(v) : short(v));
/** What is wrong with a number that didn't open a box. */
export const wrongText = (n: GNode, got: Num, want = n.least ?? n.want!) => (n.rule && !RULES[n.rule].ok(got) ? RULES[n.rule].wrong : cmp(got, want) > 0 ? `${exact(sub(got, want))} too many` : `${exact(sub(want, got))} more!`);

/** What a box wants, short enough for its sign. */
export const signOf = (n: Wish) => (n.rule ? `${RULES[n.rule].label}${n.least === undefined ? '' : ` ${exact(n.least)}+`}` : n.least !== undefined ? `${exact(n.least)}+` : exact(n.want!));

export const CELL = 112;
const SIZE = 88, TAP = 9;
type Pt = { x: number; y: number };
type Mode = { m: 'none' } | { m: 'pan' } | { m: 'pinch' } | { m: 'node'; id: number; at: Pt };
type Puff = { x: number; y: number; text: string; age: number; big?: number; kind: 'score' | 'trick' | 'cost' | 'hit' };
/** A flying speck. Specks on the floor move with it; the rest are stuck to the screen. */
type Speck = { x: number; y: number; vx: number; vy: number; fall: number; age: number; life: number; size: number; color: string; look: 'square' | 'dot' | 'star' | 'bolt'; spin: number; floor: boolean };
/** How a piece looks right now, springing towards where it really is. */
type Body = { x: number; y: number; size: number; grow: number; angle: number; spin: number; aim: number; rot: number; pop: number;
  /** 1 when its number goes nowhere, 0 when it helps. Fades between them. */
  idle: number };
/** A star flying from the Exit to the total. */
type Flyer = { from: Pt; bend: Pt; t: number; quick: number };
export const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

const center = (cx: number, cy: number): Pt => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });
const cellAt = (p: Pt) => ({ cx: Math.floor(p.x / CELL), cy: Math.floor(p.y / CELL) });
const FONT = 'ui-rounded, "Arial Rounded MT Bold", Nunito, system-ui, sans-serif';
const GOLD = '#ffd23d';
const HUES = ['#fff1c9', '#ffd9b8', '#ffc9d6', '#e6d2ff', '#cfe0ff', '#c4f0ee', '#d0f2c8'];
const INK = '#26314a';
/** Numbers flow in orange. Ways out are small points, ways in are notches cut out of the piece, and a point fits a notch. */
const FLOW = '#ff8a1f';
/** A way out that touches nothing, and one that is joined to a piece but whose number gets nowhere in the end. */
const LOOSE = '#a9a294', JOINED = '#dcb592';

export class View {
  sel: Selection = null;
  /** Machine picked from the shelf, waiting for a cell. */
  placing: Basic | Special | null = null;
  ghost: Pt | null = null;
  tags: Tags = 'some';
  private cam = { x: 1.5 * CELL, y: 1.5 * CELL, z: 1.3 };
  private w = 0; private h = 0;
  private fingers = new Map<number, Pt>();
  private start: Pt = { x: 0, y: 0 };
  private moved = false;
  private mode: Mode = { m: 'none' };
  private puffs: Puff[] = [];
  /** The labels counting the pulses of a critical, and what they made together. */
  private combo: Puff[] = [];
  private specks: Speck[] = [];
  private flyers: Flyer[] = [];
  private rings: { x: number; y: number; age: number; size: number }[] = [];
  private texts = new Map<Num, string>();
  private bodies = new Map<number, Body>();
  /** Things waiting for their moment, like the next piece in a pulse. */
  private soon: { at: number; go: () => void }[] = [];
  private clock = 0;
  private shaking = 0;
  /** How far a dragged piece tips as it swings along. */
  private lean = 0;
  /** When each new piece of land appeared. */
  private born = new Map<string, number>();
  private lit = new Map<number, number>();
  private wasHole = false;
  /** Boxes that got their number, rattling until they burst. */
  private bursting: { p: Pt; age: number; prize: Prize }[] = [];
  private wasRunning = true;
  private goal: { x: number; y: number; z: number } | null = null;
  private drift = Array.from({ length: 34 }, (_, i) => ({ x: Math.random(), y: Math.random(), size: 14 + Math.random() * 34, speed: 0.4 + Math.random(), text: String(i % 10), sway: Math.random() * 6 }));
  /** Colours for the current era. */
  paint: Painter;
  /** Called when a flying star reaches the total. */
  onBank: () => void = () => {};
  private ctx: CanvasRenderingContext2D;

  /** Show another floor, with nothing left over from the last one. */
  show(game: Game) {
    this.game = game; this.sel = this.placing = this.ghost = this.goal = null; this.mode = { m: 'none' }; this.fingers.clear();
    this.puffs = []; this.soon = []; this.bursting = []; this.rings = []; this.flyers = []; this.bodies.clear(); this.lit.clear(); this.wasHole = game.hole; this.wasRunning = game.running;
    this.fit(true);
  }

  constructor(private cv: HTMLCanvasElement, public game: Game, private hooks: ViewHooks, era: number) {
    this.paint = new Painter(era);
    this.ctx = cv.getContext('2d')!;
    addEventListener('resize', () => this.resize());
    this.resize();
    this.fit(true);
    cv.addEventListener('pointerdown', e => { if (e.button === 0) this.down(e); });
    cv.addEventListener('pointermove', e => this.drag(e));
    cv.addEventListener('pointerup', e => this.lift(e, false));
    cv.addEventListener('pointercancel', e => this.lift(e, true));
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY }); }, { passive: false });
  }

  private resize() {
    const d = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth; this.h = innerHeight;
    this.cv.width = Math.round(this.w * d); this.cv.height = Math.round(this.h * d);
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  /** Show all owned land, and enough of the land around it to see what is there. */
  fit(now = false) {
    const [x0, y0, x1, y1] = this.game.bounds(), size = CELL;
    // Keep clear of what is around the edge. The big buttons stand on the right, or on a phone in a row under the floor. On its side, a phone has the score on the left. A big screen has it in the top middle.
    const [left, right, top, low] = this.w <= 640 ? [0, 0, 105, 160] : this.h <= 480 ? [370, 110, 10, 95] : [0, 150, this.w >= 900 ? 205 : 100, 100];
    const z = this.clampZoom(Math.min((this.w - 40 - left - right) / ((x1 - x0) * size), (this.h - top - low) / ((y1 - y0) * size), 1.5));
    const goal = { x: ((x0 + x1) / 2) * size + (right - left) / 2 / z, y: ((y0 + y1) / 2) * size + (low - top) / 2 / z, z };
    if (now || CALM) this.cam = goal; else this.goal = goal;
  }
  private clampZoom = (z: number) => Math.max(0.25, Math.min(2.5, z));
  private zoom(by: number, at: Pt) {
    this.goal = null;
    const before = this.world(at);
    this.cam.z = this.clampZoom(this.cam.z * by);
    const after = this.world(at);
    this.cam.x += before.x - after.x; this.cam.y += before.y - after.y;
  }
  world = (p: Pt): Pt => ({ x: (p.x - this.w / 2) / this.cam.z + this.cam.x, y: (p.y - this.h / 2) / this.cam.z + this.cam.y });
  screen = (p: Pt): Pt => ({ x: (p.x - this.cam.x) * this.cam.z + this.w / 2, y: (p.y - this.cam.y) * this.cam.z + this.h / 2 });
  cellOnScreen = (cx: number, cy: number) => this.screen(center(cx, cy));
  cellUnder = (p: Pt) => cellAt(this.world(p));

  get carrying() { return this.mode.m === 'node' && this.moved; }
  /** Let go of whatever is being placed or carried, without putting it down. */
  cancel() { const had = !!this.placing || this.carrying; this.placing = this.ghost = null; if (this.carrying) this.mode = { m: 'none' }; return had; }
  /** Where something chosen is on screen, and how far its edge is from its middle. */
  spot(s: Selection): (Pt & { half: number }) | null {
    if (s?.kind === 'land') return { ...this.screen({ x: (s.x + 0.5) * CHUNK * CELL, y: (s.y + 0.5) * CHUNK * CELL }), half: (CHUNK * CELL * this.cam.z) / 2 };
    const b = s && this.bodies.get(s.id);
    const n = s && this.game.nodes.get(s.id), tag = n && (n.outs.includes(1) || n.got.some((v, i) => v !== null && n.ins[i] === 1)) ? 32 : 0; // room for a number tag underneath
    return b ? { ...this.screen(b), half: (CELL / 2 + tag) * this.cam.z } : null;
  }
  /** Someone is carrying or placing a piece, or moving the floor. */
  get busy() { return !!this.placing || this.fingers.size > 0; }
  select(s: Selection) {
    if (s?.kind === 'node' && !(this.sel?.kind === 'node' && this.sel.id === s.id)) { this.kick(s.id, 5); sound.play('pick'); }
    if (s?.kind === 'land') sound.play('tap');
    this.sel = s; this.hooks.selected();
  }

  // ---- Touch ----
  private down(e: PointerEvent) {
    const s = { x: e.clientX, y: e.clientY };
    if (e.isTrusted) this.cv.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, s);
    if (this.fingers.size > 1) { this.mode = { m: 'pinch' }; this.moved = true; return; }
    this.start = s; this.moved = false;
    const p = this.world(s), c = cellAt(p);
    const n = this.placing ? undefined : this.game.nodeAt(c.cx, c.cy);
    this.mode = n && !this.game.isFixed(n.id) ? { m: 'node', id: n.id, at: s } : { m: 'pan' };
  }

  private drag(e: PointerEvent) {
    const old = this.fingers.get(e.pointerId);
    if (!old) return;
    const s = { x: e.clientX, y: e.clientY };
    this.fingers.set(e.pointerId, s);
    if (this.mode.m === 'pinch') {
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      if (!other) return;
      const was = Math.hypot(old.x - other.x, old.y - other.y), now = Math.hypot(s.x - other.x, s.y - other.y);
      this.cam.x -= (s.x - old.x) / 2 / this.cam.z; this.cam.y -= (s.y - old.y) / 2 / this.cam.z;
      if (was > 10) this.zoom(now / was, { x: (s.x + other.x) / 2, y: (s.y + other.y) / 2 });
      return;
    }
    if (!this.moved && Math.hypot(s.x - this.start.x, s.y - this.start.y) < TAP) return;
    if (!this.moved && this.mode.m === 'node') sound.play('pick');
    this.moved = true;
    this.goal = null;
    if (this.mode.m === 'pan') { this.cam.x -= (s.x - old.x) / this.cam.z; this.cam.y -= (s.y - old.y) / this.cam.z; }
    else if (this.mode.m === 'node') this.mode.at = s;
  }

  private lift(e: PointerEvent, cancelled: boolean) {
    if (!this.fingers.delete(e.pointerId)) return;
    const mode = this.mode;
    if (mode.m === 'pinch') { if (this.fingers.size === 0) this.mode = { m: 'none' }; return; }
    this.mode = { m: 'none' };
    if (cancelled) return;
    const c = cellAt(this.world({ x: e.clientX, y: e.clientY }));
    if (!this.moved) return this.tap(c.cx, c.cy);
    if (mode.m !== 'node') return;
    const n = this.game.nodes.get(mode.id);
    if (!n || (c.cx === n.cx && c.cy === n.cy)) return;
    const other = this.game.nodeAt(c.cx, c.cy), b = this.bodies.get(n.id);
    if (b) Object.assign(b, this.world({ x: e.clientX, y: e.clientY })); // slides into place from the pointer
    if (this.game.move(n.id, c.cx, c.cy)) { this.sel = { kind: 'node', id: n.id }; this.hooks.selected(); this.thump(n.id, other ? 'swap' : 'place'); }
    else this.hooks.toast(this.game.hasLand(c.cx, c.cy) ? 'That building stays here' : this.game.noLand);
  }

  private tap(cx: number, cy: number) {
    if (this.placing) {
      if (this.game.isFree(cx, cy)) { this.hooks.place(this.placing, cx, cy); return; }
      this.placing = null; // anywhere else means "never mind", and the tap does what it always does
    }
    const n = this.game.nodeAt(cx, cy);
    if (n && this.game.isFixed(n.id)) { this.kick(n.id, 6); this.select(null); this.hooks.inspect(n); return; }
    if (n) {
      // First tap picks a machine, more taps turn it.
      if (this.sel?.kind === 'node' && this.sel.id === n.id && this.game.rotate(n.id)) { sound.play('turn'); this.kick(n.id, 3); }
      return this.select({ kind: 'node', id: n.id });
    }
    const x = Math.floor(cx / CHUNK), y = Math.floor(cy / CHUNK);
    if (this.game.frontier().some(f => f[0] === x && f[1] === y)) return this.select({ kind: 'land', x, y });
    this.select(null);
  }

  // ---- Juice ----
  private wait(seconds: number, go: () => void) { this.soon.push({ at: this.clock + seconds, go }); }
  /** Give a piece a springy squeeze. */
  kick(id: number, force: number) { const b = this.bodies.get(id); if (b) b.grow += CALM ? force / 3 : force; }
  shake(force: number) { if (!CALM) this.shaking = Math.max(this.shaking, force); }
  spray(p: Pt, n: number, look: Speck['look'], colors: string[], o: { speed?: number; up?: number; fall?: number; life?: number; size?: number; floor?: boolean } = {}) {
    if (CALM) n = Math.ceil(n / 4);
    for (let i = 0; i < n && this.specks.length < 420; i++) {
      const a = Math.random() * Math.PI * 2, v = (o.speed ?? 220) * (0.35 + Math.random() * 0.65);
      this.specks.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up ?? 0), fall: o.fall ?? 0, age: 0, life: (o.life ?? 0.6) * (0.7 + Math.random() * 0.5), size: (o.size ?? 9) * (0.6 + Math.random() * 0.8), color: colors[i % colors.length], look, spin: (Math.random() - 0.5) * 12, floor: o.floor ?? true });
    }
  }
  /** A piece lands: dust, a squash and a thud. */
  thump(id: number, noise: 'place' | 'swap' = 'place', cost?: Num) {
    const n = this.game.nodes.get(id);
    if (!n) return;
    const p = center(n.cx, n.cy);
    if (!this.bodies.has(id)) this.bodies.set(id, { x: p.x, y: p.y, size: 1.5, grow: -9, angle: n.rot, spin: 0, aim: n.rot, rot: n.rot, pop: 0, idle: n.useful ? 0 : 1 });
    else this.kick(id, -7);
    this.spray({ x: p.x, y: p.y + 30 }, 12, 'dot', ['#ffffff', this.paint.now.cell], { speed: 190, life: 0.45, size: 13 });
    this.shake(3);
    sound.play(noise);
    if (cost) this.puffs.push({ x: p.x, y: p.y - 40, text: `-${this.label(cost)} ★`, age: 0, kind: 'cost' });
  }
  /** A piece goes away in a puff of its own colour. */
  poof(n: GNode, loud = true) {
    const p = center(n.cx, n.cy);
    this.spray(p, 20, 'square', [NODES[n.type].color, NODES[n.type].dark, '#fff'], { speed: 300, fall: 500, up: 80, life: 0.7, size: 13 });
    if (loud) sound.play('remove');
  }
  /** Every piece of a kind hops and sparkles, after an upgrade. */
  cheer(match: (n: GNode) => boolean) {
    let i = 0;
    for (const n of this.game.nodes.values()) if (match(n)) {
      if (i > 24) break;
      this.wait(i++ * 0.035, () => { this.kick(n.id, 9); this.spray(center(n.cx, n.cy), 7, 'star', [GOLD, '#fff'], { speed: 210, up: 60, life: 0.7, size: 11 }); });
    }
  }
  /** New land tumbles into place, one square at a time. */
  unfold(x: number, y: number) {
    this.born.set(`${x},${y}`, this.clock);
    const p = { x: (x + 0.5) * CHUNK * CELL, y: (y + 0.5) * CHUNK * CELL };
    this.rings.push({ ...p, age: 0, size: 420 });
    this.spray(p, 26, 'dot', [this.paint.now.land, this.paint.now.floor], { speed: 430, life: 0.7, size: 18 });
    this.shake(9);
    sound.play('land');
  }
  party(big = false) {
    const all = Object.values(NODES).map(d => d.color);
    for (const x of big ? [0.15, 0.5, 0.85] : [0.5]) this.spray({ x: this.w * x, y: this.h * 0.42 }, big ? 60 : 80, 'square', all, { speed: 620, up: 420, fall: 1000, life: 2, size: 15, floor: false });
    this.spray({ x: this.w / 2, y: this.h * 0.42 }, 30, 'star', [GOLD, '#fff'], { speed: 560, up: 260, fall: 700, life: 1.7, size: 22, floor: false });
    this.rings.push({ x: 1.5 * CELL, y: 1.5 * CELL, age: 0, size: big ? 2600 : 1100 });
    this.shake(big ? 22 : 12);
    for (const n of this.game.nodes.values()) this.wait(Math.random() * 0.5, () => this.kick(n.id, 8));
  }

  /** What happened since last time: a pulse runs through the pieces, from the makers to the Exit. */
  takeEvents() {
    const g = this.game, all = g.events.splice(0), events = all.filter((e): e is Exclude<GameEvent, { kind: 'hole' }> => e.kind !== 'hole');
    if (all.some(e => e.kind === 'hole')) this.wait(1.6, () => this.hooks.opened({ upgrade: 'hole' })); // watch it first
    if (events.length) {
      const from = new Map<number, GNode[]>(), deep = new Map<number, number>();
      for (const n of g.nodes.values()) for (const f of n.feeds) if (f !== null) from.set(f, [...(from.get(f) ?? []), n]);
      const tied = [...g.nodes.values()].filter(n => n.shares), feeders = (n: GNode) => (n.type === 'entangler' ? tied.flatMap(t => from.get(t.id) ?? []) : from.get(n.id) ?? []); // Entanglers all go at once
      const depth = (n: GNode): number => {
        let d = deep.get(n.id);
        if (d === undefined) { deep.set(n.id, 0); d = Math.max(0, ...feeders(n).filter(x => x.made !== null).map(x => depth(x) + 1)); deep.set(n.id, d); }
        return d;
      };
      const live = [...g.nodes.values()].filter(n => n.made !== null && (!g.isFixed(n.id) || n.made !== 0n));
      const last = Math.max(1, ...live.map(depth)), gap = Math.min(0.07, Math.min(0.6, g.interval * 0.55) / last);
      const played = new Set<number>();
      const extra = events.some(e => e.kind === 'critical' && e.nth > 1); // in the middle of a critical, whose own sounds are enough
      for (const n of live) {
        const d = depth(n);
        this.wait(d * gap, () => {
          const b = this.bodies.get(n.id);
          if (b) { b.pop = 1; this.kick(n.id, (n.type === 'exit' ? 7 : 4) * (extra ? 0.6 : 1)); }
          if (n.type === 'exit') { if (!extra) sound.play('bank'); this.launch(n, extra ? 2 : 8); }
          else if (!extra && !played.has(d) && played.size < 9) { played.add(d); sound.chime(Math.min(d, 12), g.interval < 2 ? 0.028 : 0.045); }
        });
      }
      for (const e of events) {
        if (e.kind === 'beat') continue; // only for the pieces to move to
        if (e.kind === 'open') { this.bursting.push({ p: center(e.cx, e.cy), age: 0, prize: e.prize }); sound.play('knock'); continue; }
        const n = g.nodes.get(e.node);
        if (!n || this.puffs.length > 60) continue;
        this.wait(depth(n) * gap, () => {
          const c = center(n.cx, n.cy);
          if (e.kind === 'trick') {
            this.puffs.push({ x: c.x, y: c.y - 44, text: `${e.text}!`, age: 0, kind: 'trick' });
            this.spray(c, 12, 'star', [GOLD, '#fff'], { speed: 270, life: 0.6, size: 13 });
            this.kick(n.id, 6); sound.play('trick');
            return;
          }
          if (e.kind === 'wrong') {
            this.puffs.push({ x: c.x, y: c.y - 40, text: wrongText(n, e.val), age: 0, kind: 'hit' });
            this.kick(n.id, 6); sound.play('hit');
            return;
          }
          if (e.kind === 'critical') {
            const end = e.nth >= e.of, big = e.nth === 1 || end;
            // One label counts the pulses and another adds up the stars. They stay up until the last pulse, and grow as it goes.
            if (e.nth === 1 || !this.puffs.includes(this.combo[0])) { this.combo = [{ x: c.x, y: c.y - 112, text: '', age: 0, kind: 'trick' }]; this.puffs.push(...this.combo); }
            if (e.nth > 1 && this.combo.length < 2) { const sum: Puff = { x: c.x, y: c.y + 24, text: '', age: 0, kind: 'score' }; this.combo.push(sum); this.puffs.push(sum); }
            const [count, sum] = this.combo;
            count.text = e.nth === 1 ? 'Critical!' : `Critical! ×${e.nth}`; count.big = Math.min(1.9, 1.2 + e.nth * 0.035);
            if (sum) { sum.text = `+${short(mul(n.made ?? 0n, BigInt(e.nth)))} ★`; sum.big = Math.min(1.5, 1 + e.nth * 0.02); }
            for (const p of this.combo) p.age = e.nth === 1 ? 0 : 0.12;
            this.spray(c, big ? 26 : 7, 'star', [GOLD, '#fff'], { speed: big ? 430 : 330, up: 80, life: big ? 0.9 : 0.6, size: big ? 17 : 13 });
            if (big || e.nth % 3 === 0) this.rings.push({ ...c, age: 0, size: big ? 260 : 170 });
            this.shake(big ? 5 : 2);
            if (big) this.kick(n.id, 11);
            if (e.nth === 1) sound.play('critical'); else sound.strike(e.nth - 1);
            if (end && e.of > 5) sound.play('trick');
            return;
          }
          if (extra) return; // the critical's own label adds these up
          const [dx, dy] = STEP[e.side];
          this.puffs.push({ x: c.x + dx * 52, y: c.y + dy * 52, text: `+${this.label(e.val)} ★`, age: 0, kind: e.kind });
        });
      }
    }
    this.watchPower();
  }
  private launch(exit: GNode, most = 8) {
    if (CALM) { this.onBank(); return; }
    const from = this.screen(center(exit.cx, exit.cy)), n = Math.min(most, 2 + Math.ceil(short(exit.made!).length / 2));
    if (this.flyers.length > 40) return;
    for (let i = 0; i < n; i++) this.flyers.push({ from, bend: { x: from.x + (Math.random() - 0.5) * 420, y: from.y - 60 - Math.random() * 220 }, t: -i * 0.07, quick: 1.5 + Math.random() * 0.4 });
  }
  /** Sparks when a Power Plant starts, and a sigh when the factory stops. */
  private watchPower() {
    const g = this.game;
    for (const n of g.nodes.values()) if (n.type === 'plant') {
      const was = this.lit.get(n.id), on = n.power > (was ?? 0); // more than before
      this.lit.set(n.id, n.power);
      if (was === undefined || was === n.power || (!on && n.power)) continue;
      sound.play(on ? 'plantOn' : 'plantOff');
      this.kick(n.id, on ? 12 : -5);
      if (!on) continue;
      const p = center(n.cx, n.cy);
      this.spray(p, 22, 'bolt', [GOLD, '#fff'], { speed: 420, life: 0.8, size: 20 });
      this.rings.push({ ...p, age: 0, size: 340 });
      this.puffs.push({ x: p.x, y: p.y - 48, text: `+${n.power} ⚡`, age: 0, kind: 'trick' });
      this.shake(8);
    }
    if (g.hole !== this.wasHole) {
      this.wasHole = g.hole;
      if (g.hole) { this.wasRunning = false; sound.play('hole'); this.shake(22); for (const n of g.nodes.values()) if (n.stuck && n.type === 'entangler') this.rings.push({ ...center(n.cx, n.cy), age: 0, size: 420 }); }
    }
    if (g.running !== this.wasRunning) { this.wasRunning = g.running; sound.play(g.running ? 'powerUp' : 'powerDown'); if (g.running) this.cheer(n => n.power > 0); else this.shake(10); }
  }

  // ---- Drawing ----
  private label(v: Num) {
    let t = this.texts.get(v);
    if (t === undefined) { if (this.texts.size > 500) this.texts.clear(); this.texts.set(v, (t = short(v))); }
    return t;
  }
  private box(x: number, y: number, w: number, h: number, r: number) { this.ctx.beginPath(); this.ctx.roundRect(x, y, w, h, r); }
  /** A gold star (value) or bolt (power), centred on x, y. */
  private icon(kind: '★' | '⚡', x: number, y: number, size: number, outline = true, fill = GOLD) {
    const c = this.ctx, r = size / 2;
    c.beginPath();
    if (kind === '★') for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, d = i % 2 ? r * 0.52 : r; c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
    else for (const [px, py] of [[0.15, -1], [-0.6, 0.15], [-0.08, 0.15], [-0.2, 1], [0.6, -0.25], [0.08, -0.25]]) c.lineTo(x + px * r, y + py * r);
    c.closePath(); c.lineJoin = 'round';
    if (outline) { c.lineWidth = Math.max(2, size * 0.17); c.strokeStyle = INK; c.stroke(); }
    c.fillStyle = fill; c.fill();
  }
  /** Words, with ★ and ⚡ drawn as icons. Shrinks to fit `max`. `rim` is a dark edge, for white words on a bright piece. */
  private text(s: string, x: number, y: number, size: number, color: string, max?: number, rim = 0) {
    const c = this.ctx, bits = s.split(/\s*([★⚡])\s*/).filter(Boolean), isIcon = (b: string) => b === '★' || b === '⚡';
    const width = () => bits.reduce((w, b) => w + (isIcon(b) ? size * 1.4 : c.measureText(b).width), 0);
    c.font = `900 ${size}px ${FONT}`;
    let w = width();
    if (max && w > max) { size *= max / w; c.font = `900 ${size}px ${FONT}`; w = width(); }
    c.fillStyle = color; c.textBaseline = 'middle';
    if (bits.length < 2 && !isIcon(s)) { c.textAlign = 'center'; if (rim) { c.lineWidth = rim; c.lineJoin = 'round'; c.strokeStyle = INK; c.strokeText(s, x, y); } c.fillText(s, x, y); return; }
    c.textAlign = 'left';
    let at = x - w / 2;
    for (const b of bits) {
      if (isIcon(b)) { this.icon(b as '★', at + size * 0.7, y - size * 0.04, size * 0.95); at += size * 1.4; }
      else { c.fillStyle = color; c.fillText(b, at, y); at += c.measureText(b).width; }
    }
  }

  private advance(dt: number) {
    this.clock += dt;
    const due = this.soon.filter(s => s.at <= this.clock);
    if (due.length) { this.soon = this.soon.filter(s => s.at > this.clock); for (const s of due) s.go(); }
    if (this.goal) {
      const k = 1 - Math.exp(-dt * 7), g = this.goal;
      this.cam.x += (g.x - this.cam.x) * k; this.cam.y += (g.y - this.cam.y) * k; this.cam.z += (g.z - this.cam.z) * k;
      if (Math.abs(g.z - this.cam.z) < 0.002 && Math.hypot(g.x - this.cam.x, g.y - this.cam.y) < 1) this.goal = null;
    }
    this.shaking = this.shaking < 0.3 ? 0 : this.shaking * Math.exp(-dt * 8);
    const step = Math.min(dt, 0.034); // springs stay calm on slow frames
    for (const [id, b] of this.bodies) {
      const n = this.game.nodes.get(id);
      if (!n) { this.bodies.delete(id); this.lit.delete(id); continue; }
      const p = center(n.cx, n.cy), k = 1 - Math.exp(-dt * 16);
      // A piece being dragged belongs to the pointer, so nothing may pull it home.
      if (!(this.mode.m === 'node' && this.moved && this.mode.id === id)) { b.x += (p.x - b.x) * k; b.y += (p.y - b.y) * k; }
      b.grow += ((1 - b.size) * 420 - b.grow * 17) * step; b.size = Math.max(0.5, Math.min(1.7, b.size + b.grow * step));
      if (n.rot !== b.rot) { b.aim += (((n.rot - b.rot) % 4) + 4) % 4; b.rot = n.rot; }
      b.spin += ((b.aim - b.angle) * 420 - b.spin * 24) * step; b.angle += b.spin * step;
      b.pop = Math.max(0, b.pop - dt * 3);
      b.idle += (Number(!n.useful) - b.idle) * (1 - Math.exp(-dt * 7));
    }
    for (const n of this.game.nodes.values()) if (!this.bodies.has(n.id)) { const p = center(n.cx, n.cy); this.bodies.set(n.id, { x: p.x, y: p.y, size: 0.6, grow: 0, angle: n.rot, spin: 0, aim: n.rot, rot: n.rot, pop: 0, idle: n.useful ? 0 : 1 }); }
    for (const f of this.specks) { f.age += dt; f.vy += f.fall * dt; f.x += f.vx * dt; f.y += f.vy * dt; if (!f.fall) { f.vx *= 1 - 3 * step; f.vy *= 1 - 3 * step; } }
    this.specks = this.specks.filter(f => f.age < f.life);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter(r => r.age < 0.8);
  }

  private background(dt: number) {
    const c = this.ctx, k = this.paint.now, era = ERAS[this.eraNow];
    c.fillStyle = k.ground; c.fillRect(0, 0, this.w, this.h);
    this.drift.forEach((d, i) => {
      if (!CALM) d.y = (d.y - (era.rise * d.speed * dt) / this.h + 1) % 1;
      const span = (v: number, m: number) => (((v % m) + m) % m) - 50;
      const x = span(d.x * (this.w + 100) - this.cam.x * 0.15 * d.speed + Math.sin(this.clock * 0.5 + d.sway) * 18, this.w + 100), y = span(d.y * (this.h + 100) - this.cam.y * 0.15 * d.speed, this.h + 100);
      if (era.twinkle && i % 2) { c.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(this.clock * d.speed * 1.4 + d.sway)); this.icon('★', x, y, d.size * 0.32, false, k.drift); }
      else { c.globalAlpha = 0.2; this.text(d.text, x, y, d.size, k.drift); }
    });
    c.globalAlpha = 1;
  }
  eraNow = 0;

  draw(dt: number) {
    this.advance(dt);
    const c = this.ctx, g = this.game, size = CHUNK * CELL, k = this.paint.now;
    this.background(dt);
    c.save();
    c.translate(this.w / 2 + (Math.random() - 0.5) * this.shaking, this.h / 2 + (Math.random() - 0.5) * this.shaking); c.scale(this.cam.z, this.cam.z); c.translate(-this.cam.x, -this.cam.y);

    for (const [x, y] of g.frontier()) {
      const price = g.chunkPrice(x, y), can = gte(g.total, price), on = this.sel?.kind === 'land' && this.sel.x === x && this.sel.y === y;
      const mx = (x + 0.5) * size, my = (y + 0.5) * size, what = g.feature(x, y), beat = CALM ? 0 : Math.sin(this.clock * 3 + x * 2 + y);
      const inset = 8 - (can ? 2 * beat : 0) - (on ? 4 : 0);
      this.box(x * size + inset, y * size + inset, size - inset * 2, size - inset * 2, 22);
      c.fillStyle = can ? k.land : k.poor; c.fill();
      c.setLineDash([14, 12]); c.lineDashOffset = can && !CALM ? -this.clock * 26 : 0; c.lineWidth = on ? 8 : 4; c.strokeStyle = on ? GOLD : k.dash; c.stroke(); c.setLineDash([]);
      if (what === 'chest') this.chest(mx, my - 52, can);
      if (what === 'plant' || what === 'box') {
        this.shape(what, 0, { x: mx, y: my - 48 }, 1.05 + 0.02 * beat);
      }
      this.text('Expand', mx, my + (what ? 50 : -20), 34, k.words);
      this.text(`${short(price)} ★`, mx, my + (what ? 92 : 24), 34, k.words, size - 60);
    }
    const held = this.mode.m === 'node' && this.moved ? this.mode : null;
    const aim = this.ghost ? cellAt(this.world(this.ghost)) : held ? cellAt(this.world(held.at)) : null;
    for (const key of g.chunks) {
      const [x, y] = key.split(',').map(Number), age = this.clock - (this.born.get(key) ?? -9);
      const whole = g.wholeLand;
      if (age > 0.5 && whole) { c.fillStyle = k.floor; c.fillRect(x * size, y * size, size, size); }
      for (let i = 0; i < CHUNK * CHUNK; i++) {
        const cx = x * CHUNK + (i % CHUNK), cy = y * CHUNK + Math.floor(i / CHUNK), q = center(cx, cy);
        if (!whole) { if (!g.hasLand(cx, cy)) continue; c.fillStyle = k.floor; c.fillRect(q.x - CELL / 2 - 0.5, q.y - CELL / 2 - 0.5, CELL + 1, CELL + 1); }
        const open = (this.placing || held) && g.isFree(cx, cy), t = CALM ? 1 : Math.max(0, Math.min(1, (age - i * 0.05) / 0.28));
        const s = t < 1 ? 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2 : 1; // overshoots a little, then settles
        const half = ((CELL - 6) / 2) * Math.max(0, s) - (open ? 3 + 3 * Math.sin(this.clock * 6 + cx + cy) : 0);
        this.box(q.x - half, q.y - half, half * 2, half * 2, 14);
        c.fillStyle = aim?.cx === cx && aim.cy === cy ? '#7fd6a2' : open ? '#c3efd3' : k.cell; c.fill();
      }
    }
    for (const r of this.rings) {
      const t = r.age / 0.8;
      c.globalAlpha = 1 - t; c.lineWidth = 26 * (1 - t) + 2; c.strokeStyle = '#fff';
      c.beginPath(); c.arc(r.x, r.y, r.size * (1 - (1 - t) ** 2), 0, 7); c.stroke(); c.globalAlpha = 1;
    }

    const all = [...g.nodes.values()].filter(n => n.id !== held?.id);
    for (const n of all) if (n.type === g.heart) this.timer(n);
    this.bonds(all.filter(n => n.type === 'entangler'));
    for (const n of all) this.links(n, false);
    for (const n of all) this.node(n);
    for (const n of all) this.links(n, true);
    for (const n of all) if (n.type === 'box') this.plate(n);
    if (g.hole) for (const n of all) if (n.type === 'entangler' && n.stuck && all.some(f => f.stuck && f.feeds.includes(n.id))) this.swirl(this.bodies.get(n.id)!);
    this.burst(dt);
    // Outline the square it will land on. Dropping on another piece swaps them.
    const under = aim && g.nodeAt(aim.cx, aim.cy);
    if (aim && (g.isFree(aim.cx, aim.cy) || (held && under && !g.isFixed(under.id)))) {
      const q = center(aim.cx, aim.cy), h = CELL / 2 + 2;
      for (const [w, col] of [[12, INK], [6, GOLD]] as const) { this.box(q.x - h, q.y - h, h * 2, h * 2, 18); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
    }
    if (held) {
      const n = g.nodes.get(held.id), b = this.bodies.get(held.id);
      if (n && b) {
        // Always exactly at the pointer: what you see is where it lands. Only the lean is springy.
        const at = this.world(held.at), push = dt > 0 ? (at.x - b.x) / dt : 0;
        this.lean += (Math.max(-0.25, Math.min(0.25, push * 0.0004)) - this.lean) * (1 - Math.exp(-dt * 12));
        b.x = at.x; b.y = at.y;
        c.globalAlpha = 0.25; this.box(b.x - 42, b.y - 30, 84, 84, 18); c.fillStyle = '#000'; c.fill(); c.globalAlpha = 1;
        c.save(); c.translate(b.x, b.y); if (!CALM) c.rotate(this.lean); this.shape(n.type, b.angle, { x: 0, y: 0 }, 1.12, n); c.restore();
      }
    }
    if (this.ghost && this.placing) {
      const p = this.world(this.ghost);
      c.globalAlpha = 0.25; this.box(p.x - 42, p.y - 30, 84, 84, 18); c.fillStyle = '#000'; c.fill(); c.globalAlpha = 1;
      this.shape(this.placing, 0, p, 1.12);
    }
    this.drawSpecks(true);
    for (const p of this.puffs) {
      p.age += dt;
      c.globalAlpha = Math.max(0, Math.min(1, 2.2 - p.age * 2));
      const y = p.y - 52 * (1 - (1 - Math.min(1, p.age)) ** 2), grow = Math.min(1, 0.4 + p.age * 6);
      const big = (p.kind === 'score' ? 26 : p.kind === 'cost' ? 22 : 19) * grow * (p.big ?? 1), w = p.text.length * big * 0.62 + 26, h = big * 1.6;
      this.box(p.x - w / 2, y - h / 2, w, h, h / 2);
      c.fillStyle = p.kind === 'trick' ? GOLD : p.kind === 'cost' ? '#fff' : p.kind === 'hit' ? NODES.box.dark : '#1a6847'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      this.text(p.text, p.x, y + 1, big, p.kind === 'score' || p.kind === 'hit' ? '#fff' : INK, w - 14);
    }
    c.globalAlpha = 1;
    this.puffs = this.puffs.filter(p => p.age < 1.1);
    c.restore();
    this.drawSpecks(false);
    this.drawFlyers(dt);
  }

  private drawSpecks(floor: boolean) {
    const c = this.ctx;
    for (const f of this.specks) if (f.floor === floor) {
      c.globalAlpha = Math.min(1, (1 - f.age / f.life) * 2);
      c.save(); c.translate(f.x, f.y); c.rotate(f.spin * f.age);
      if (f.look === 'star' || f.look === 'bolt') this.icon(f.look === 'star' ? '★' : '⚡', 0, 0, f.size * 1.6, true, f.color);
      else { c.fillStyle = f.color; if (f.look === 'dot') { c.beginPath(); c.arc(0, 0, f.size * (1 - (f.age / f.life) * 0.6), 0, 7); c.fill(); } else c.fillRect(-f.size / 2, -f.size / 2, f.size, f.size * 0.7); }
      c.restore();
    }
    c.globalAlpha = 1;
  }
  private drawFlyers(dt: number) {
    if (!this.flyers.length) return;
    const r = document.getElementById('total')!.getBoundingClientRect(), to = { x: r.left + Math.min(r.width, 60) / 2, y: r.top + r.height / 2 };
    for (const f of this.flyers) {
      f.t += dt * f.quick;
      const t = Math.max(0, Math.min(1, f.t)) ** 1.5, u = 1 - t;
      if (f.t > 0) this.icon('★', u * u * f.from.x + 2 * u * t * f.bend.x + t * t * to.x, u * u * f.from.y + 2 * u * t * f.bend.y + t * t * to.y, 24 - 6 * t);
      if (f.t >= 1) this.onBank();
    }
    this.flyers = this.flyers.filter(f => f.t < 1);
  }

  /** The join between touching machines: a bridge underneath, then the number passing through on top. */
  /** Does a number go through this way out and all the way to a building? */
  private reaches(n: GNode, i: number) {
    const to = n.feeds[i] == null ? undefined : this.game.nodes.get(n.feeds[i]!);
    return n.made !== null && !!to?.useful;
  }
  /** Is it part of a working circuit? Nothing is while the power is short. */
  private active(n: GNode, i: number) { return this.game.running && this.reaches(n, i); }
  /** A black hole over a piece, with everything spiralling in. */
  private swirl(p: Pt) {
    const c = this.ctx, t = CALM ? 0 : this.clock, r = 25 + 2 * Math.sin(t * 4);
    c.save(); c.translate(p.x, p.y); c.lineCap = 'round';
    c.globalAlpha = 0.35; c.beginPath(); c.arc(0, 0, r + 26, 0, 7); c.fillStyle = '#1a0b2e'; c.fill(); c.globalAlpha = 1;
    for (let i = 0; i < 3; i++) { // arms winding inwards
      c.beginPath();
      for (let k = 0; k <= 14; k++) { const a = (i * Math.PI * 2) / 3 - t * 3 + k * 0.17, d = r + 30 - k * 2; c.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
      c.lineWidth = 6; c.strokeStyle = [NODES.entangler.color, '#fff', GOLD][i]; c.stroke();
    }
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = '#0b0416'; c.fill(); c.lineWidth = 4; c.strokeStyle = GOLD; c.stroke();
    for (let i = 0; i < 9; i++) { const k = (t * 0.6 + i / 9) % 1, a = i * 2.4 - t * 2 - k * 5, d = 95 - 80 * k; c.globalAlpha = Math.min(1, k * 3); this.icon('★', Math.cos(a) * d, Math.sin(a) * d, 13 * (1 - k * 0.7)); }
    c.restore();
  }
  /** Two strands twisting round each other between Entanglers, wherever they are. Three or more meet in the middle. */
  private bonds(tied: GNode[]) {
    const at = tied.map(n => this.bodies.get(n.id)).filter(b => !!b);
    if (at.length < 2) return;
    const c = this.ctx, bright = tied.some(n => this.chosen(n.id)) || this.placing === 'entangler', pop = Math.max(...at.map(b => b.pop)), on = this.game.running && tied.some(n => n.useful);
    const mid = { x: at.reduce((a, b) => a + b.x, 0) / at.length, y: at.reduce((a, b) => a + b.y, 0) / at.length };
    c.save(); c.lineCap = c.lineJoin = 'round';
    for (const [a, b] of at.length === 2 ? [[at[0], at[1]]] : at.map(p => [p, mid])) {
      const long = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / (long || 1), uy = (b.y - a.y) / (long || 1), steps = Math.max(2, Math.min(160, Math.ceil(long / 7)));
      for (const [way, color] of [[1, NODES.entangler.color], [-1, '#fff']] as const) {
        c.beginPath();
        for (let i = 0; i <= steps; i++) {
          const d = (long * i) / steps, off = way * (7 + pop * 5) * Math.sin(d / 13 - (CALM ? 0 : this.clock * (on ? 5 : 1.5)));
          c.lineTo(a.x + ux * d - uy * off, a.y + uy * d + ux * off);
        }
        c.globalAlpha = bright ? 0.95 : on ? 0.5 + pop * 0.45 : 0.3;
        c.lineWidth = 7; c.strokeStyle = INK; c.stroke(); c.lineWidth = 4; c.strokeStyle = color; c.stroke();
      }
    }
    c.restore();
  }
  /** Numbers between pieces grow as the view zooms out, so they can still be read. */
  private get tagSize() { return Math.max(1, 11 / (17 * this.cam.z)); }
  /** Too far out for them to fit. Only the chosen piece keeps its numbers. */
  get far() { return this.tagSize > 1.5; }
  private chosen(id: number | null) { return this.sel?.kind === 'node' && this.sel.id === id; }
  /** The pipes between pieces, then the number tags on them. `tags` says which show, and every way in and out of the chosen piece always has one. */
  private links(n: GNode, numbers: boolean) {
    const c = this.ctx, b = this.bodies.get(n.id), p = center(n.cx, n.cy);
    if (!b || Math.hypot(b.x - p.x, b.y - p.y) > 12) return; // still sliding into place
    n.feeds.forEach((to, i) => {
      const near = this.chosen(n.id) || (to !== null && this.chosen(to));
      if ((to === null && !(numbers && near)) || (this.mode.m === 'node' && this.moved && this.mode.id === to)) return;
      const [dx, dy] = STEP[n.outs[i]], live = this.active(n, i);
      const x = p.x + (dx * CELL) / 2, y = p.y + (dy * CELL) / 2;
      if (!numbers) { // one long arrow, from the way out into the notch it fits
        c.save(); c.translate(x, y); c.rotate((n.outs[i] * Math.PI) / 2);
        c.beginPath(); for (const [px, py] of [[-16, -9], [9, -9], [9, -14], [12, -14], [25, 0], [12, 14], [9, 14], [9, 9], [-16, 9]]) c.lineTo(px, py);
        c.closePath(); c.fillStyle = n.stuck && this.game.nodes.get(to!)?.stuck ? (this.game.hole ? NODES.entangler.color : NODES.inc.color) : !live ? JOINED : b.pop > 0.3 ? GOLD : FLOW; c.fill(); c.restore();
        return;
      }
      if (!near && (this.far || this.tags === 'none' || n.made === null || (this.tags === 'some' && !this.reaches(n, i)))) return;
      const v = n.made, out = to === null ? 20 : 0; // clear of the point when nothing is there
      const s = v === null ? '?' : this.label(v);
      const big = ((near ? 1.15 : 1) + 0.4 * Math.sin(b.pop * Math.PI)) * this.tagSize, slide = out + 9 * Math.sin(b.pop * Math.PI);
      c.font = `900 17px ${FONT}`;
      const w = Math.min(66, Math.max(28, c.measureText(s).width + 12)) * big, h = 26 * big, qx = x + dx * slide, qy = y + dy * slide;
      this.box(qx - w / 2, qy - h / 2, w, h, 9);
      c.fillStyle = !live ? '#fff' : HUES[Math.max(0, s.length - 1) % HUES.length]; c.fill();
      c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
      this.text(s, qx, qy + 1, 17 * big, INK, w - 8);
    });
  }

  /** A band round the Exit that fills up clockwise until the next pulse. */
  private timer(n: GNode) {
    const c = this.ctx, b = this.bodies.get(n.id)!, g = this.game, r = 18, h = SIZE / 2 + 7, t = !g.running ? 0 : g.burst ? 1 : Math.min(1, g.beat / g.interval); // full all through a critical
    const long = 8 * (h - r) + 2 * Math.PI * r;
    c.save(); c.translate(b.x, b.y); c.scale(b.size, b.size); c.lineCap = 'butt';
    c.beginPath(); c.moveTo(0, -h); c.arcTo(h, -h, h, 0, r); c.arcTo(h, h, 0, h, r); c.arcTo(-h, h, -h, 0, r); c.arcTo(-h, -h, 0, -h, r); c.closePath();
    c.lineWidth = 11; c.strokeStyle = g.running ? INK : '#8a3a30'; c.stroke();
    if (t > 0) { c.setLineDash([long * t, long]); c.lineDashOffset = 0; c.lineWidth = 6; c.strokeStyle = GOLD; c.stroke(); c.setLineDash([]); }
    c.restore();
  }

  /** Draws one piece on its own small canvas, with its ways in and out. */
  preview(cv: HTMLCanvasElement, type: Basic | Special, rot = 0, n?: GNode) {
    const wide = 116, d = Math.min(devicePixelRatio || 1, 2), size = Math.round(wide * d), was = this.ctx;
    if (cv.width !== size) cv.width = cv.height = size;
    this.ctx = cv.getContext('2d')!;
    this.ctx.setTransform(d, 0, 0, d, 0, 0); this.ctx.clearRect(0, 0, wide, wide);
    this.shape(type, rot, { x: wide / 2, y: wide / 2 }, 1, type === 'pass' ? n : undefined); // that one shows which way it goes now
    this.ctx = was;
  }

  private node(n: GNode) {
    const c = this.ctx, b = this.bodies.get(n.id)!, on = this.chosen(n.id), live = this.game.running || this.game.isFixed(n.id);
    // The chosen piece breathes, and a working plant hums.
    const s = b.size * (CALM ? 1 : on ? 1 + 0.025 * Math.sin(this.clock * 6) : n.type === 'plant' && n.power ? 1 + 0.03 * Math.sin(this.clock * 9) : 1);
    if (n.type === 'plant' && n.power) { c.globalAlpha = 0.25 + 0.12 * Math.sin(this.clock * 5); c.beginPath(); c.arc(b.x, b.y, 74, 0, 7); c.fillStyle = GOLD; c.fill(); c.globalAlpha = 1; }
    if (on) for (const [m, col] of [[8, INK], [4, '#fff']] as const) { const h = (SIZE / 2 + m) * s; this.box(b.x - h, b.y - h, h * 2, h * 2, 20); c.fillStyle = col; c.fill(); }
    this.shape(n.type, b.angle, b, s, n, b.pop, 2 - s, !live);
  }
  /** Open boxes swell and shake, then pop and hand over the prize. */
  private burst(dt: number) {
    const c = this.ctx;
    for (const o of this.bursting) {
      o.age += dt;
      const t = Math.min(1, o.age / 0.9);
      c.save(); c.translate(o.p.x, o.p.y); if (!CALM) c.rotate(Math.sin(o.age * 45) * 0.12 * t);
      this.shape('box', 0, { x: 0, y: 0 }, 1 + 0.3 * t, undefined, t);
      c.restore();
      if (o.age < 0.9) continue;
      this.spray(o.p, 34, 'square', [NODES.box.color, NODES.box.dark, GOLD], { speed: 460, fall: 600, up: 160, life: 0.9, size: 16 });
      this.spray(o.p, 16, 'star', [GOLD, '#fff'], { speed: 380, life: 0.9, size: 18 });
      this.rings.push({ ...o.p, age: 0, size: 260 });
      this.shake(10); sound.play('treasure');
      this.hooks.opened(o.prize);
    }
    this.bursting = this.bursting.filter(o => o.age < 0.9);
  }
  /** The number a box wants, always in full, on a sign wide enough for it. */
  private plate(n: GNode) {
    const c = this.ctx, b = this.bodies.get(n.id)!, t = signOf(n), size = t.length < 6 ? 24 : t.length > 9 && n.rule ? 16 : 20;
    const w = Math.max(56, Math.min(CELL * 2.4, t.length * size * 0.62 + 22)), h = size * 1.3, y = b.y + 9; // clear of the ways in
    this.box(b.x - w / 2, y - h / 2, w, h, 10); c.fillStyle = n.trick ? '#1f8f5f' : '#fff'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
    this.text(t, b.x, y + 1, size, n.trick ? '#fff' : NODES.box.dark, w - 12);
  }
  private padlock(x: number, y: number, s: number) {
    const c = this.ctx;
    c.beginPath(); c.arc(x, y - s * 0.12, s * 0.26, Math.PI, 0); c.lineTo(x + s * 0.26, y + s * 0.1); c.moveTo(x - s * 0.26, y - s * 0.12); c.lineTo(x - s * 0.26, y + s * 0.1);
    c.lineWidth = s * 0.26; c.strokeStyle = INK; c.stroke(); c.lineWidth = s * 0.12; c.strokeStyle = '#e8ecf6'; c.stroke();
    this.box(x - s * 0.42, y - s * 0.02, s * 0.84, s * 0.52, s * 0.1); c.fillStyle = GOLD; c.fill(); c.lineWidth = s * 0.08; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.arc(x, y + s * 0.22, s * 0.09, 0, 7); c.fillStyle = INK; c.fill();
  }
  private chest(x: number, y: number, can: boolean) {
    const c = this.ctx, beat = this.clock * 1.1 + x * 0.01;
    c.save(); c.translate(x, y);
    if (!CALM && beat % 3 < 0.5) c.rotate(Math.sin(this.clock * 38) * 0.07); // something wants to get out
    c.lineWidth = 5; c.strokeStyle = INK;
    this.box(-46, -6, 92, 44, 8); c.fillStyle = '#a8562a'; c.fill(); c.stroke();
    c.beginPath(); c.roundRect(-46, -38, 92, 34, [22, 22, 4, 4]); c.fillStyle = '#c8743c'; c.fill(); c.stroke();
    this.box(-11, -14, 22, 24, 5); c.fillStyle = GOLD; c.fill(); c.stroke();
    if (can) for (let i = 0; i < 3; i++) { const t = (this.clock * 0.7 + i / 3) % 1; c.globalAlpha = 1 - t; this.icon('★', (i - 1) * 42, -34 - t * 34, 16 * Math.sin(t * Math.PI) + 4); }
    c.restore();
  }

  /** `wide` lets a squashed piece get wider as it gets shorter. */
  private shape(type: NodeType, angle: number, p: Pt, scale: number, n?: GNode, pop = 0, wide = scale, off = false) {
    const c = this.ctx, d = NODES[type], h = SIZE / 2, up = this.game.up;
    c.save();
    c.translate(p.x, p.y); c.scale(CALM ? scale : (scale + (n ? wide : scale)) / 2 + (scale - 1) * 0.5, scale);
    const ways = type === 'pass' && n ? { ins: n.ins, outs: n.outs } : { ins: insOf(type, up), outs: outsOf(type, up) }; // a Pass-Thru has none until it fits
    const deep = ways.ins.length > 3 ? 11 : 15, half = deep + 1; // four deep notches would leave an X
    // The body, with a notch cut right out of it for every way in.
    const body = () => {
      c.beginPath(); c.rect(-SIZE, -SIZE, SIZE * 2, SIZE * 2);
      for (const side of ways.ins) {
        const a = ((side + angle) * Math.PI) / 2, at = (x: number, y: number): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
        c.moveTo(...at(h + 2, -half - 2)); c.lineTo(...at(h - deep, 0)); c.lineTo(...at(h + 2, half + 2)); c.closePath();
      }
      c.clip('evenodd');
    };
    c.save(); body();
    this.box(-h, -h, SIZE, SIZE, 16); c.fillStyle = type === 'plant' && n?.power ? '#c07f00' : d.dark; c.fill();
    this.box(-h, -h, SIZE, SIZE - 7, 16); c.fillStyle = type === 'plant' && n?.power ? '#ffbf1f' : d.color; c.fill(); // a working plant lights up
    c.globalAlpha *= 0.22; this.box(-h + 7, -h + 5, SIZE - 14, 15, 8); c.fillStyle = '#fff'; c.fill(); c.globalAlpha /= 0.22;
    if (pop && (!n || n.useful)) { const was = c.globalAlpha; c.globalAlpha = was * pop * (n ? 0.1 : 0.5); /* faint, so a pulse passing never looks like a faded piece */ this.box(-h, -h, SIZE, SIZE, 16); c.fillStyle = '#fff'; c.fill(); c.globalAlpha = was; }

    c.restore();
    c.save();
    c.rotate((angle * Math.PI) / 2);
    c.lineJoin = c.lineCap = 'round';
    ways.ins.forEach((side, i) => { // a bright lip, so the notch shows on any colour. It lights up gold in a working circuit
      const live = !!n?.useful && n.got[i] != null && this.game.running;
      c.save(); c.rotate((side * Math.PI) / 2);
      c.beginPath(); c.moveTo(h - 1, 1 - half); c.lineTo(h - deep, 0); c.lineTo(h - 1, half - 1); c.lineWidth = live ? 5 : 4; c.strokeStyle = live ? GOLD : '#fff'; c.stroke(); c.restore();
    });
    ways.outs.forEach((side, i) => {
      const joined = !n || n.feeds[i] != null, x = h - 1 + (joined ? pop * 4 : 0); // a way out that leads nowhere is a dull shadow of itself
      c.save(); c.rotate((side * Math.PI) / 2);
      c.beginPath(); c.moveTo(x, -14); c.lineTo(x + 13, 0); c.lineTo(x, 14); c.closePath();
      c.fillStyle = c.strokeStyle = !joined ? LOOSE : !n || this.active(n, i) ? FLOW : JOINED; c.lineWidth = 3; c.stroke(); c.fill(); c.restore();
    });
    c.restore();

    // Words stay upright however the machine is turned.
    if (n?.type === 'plant') { // the power it gives, over the number it wants. Grey and dull when off, gold and bright with a green sign when on
      const away = this.game.plantDistance(n), gives = `${this.game.plantGives(n)}`, on = n.power > 0;
      c.font = `900 26px ${FONT}`;
      const w = c.measureText(gives).width;
      this.text(gives, -12, -11, 26, on ? INK : '#d5dae6');
      this.icon('⚡', 1 + w / 2, -12, 25, true, on ? '#fff' : '#aab2c4');
      this.box(-31, 4, 62, 24, 8); c.fillStyle = on ? '#1f8f5f' : '#fff'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      this.text(`${short(plantNeed(away, up))}+`, 0, 17, 17, on ? '#fff' : INK, 52);
    } else if (type === 'plant') this.icon('⚡', 0, -2, 38);
    else if (type === 'box') { this.padlock(0, n ? -14 : -3, n ? 21 : 42); }
    else if (type === 'exit') this.icon('★', 0, -3, 46);
    else if (n?.jam) this.text('JAM!', 0, -2, 24, '#ffd0c4', SIZE - 20, 6);
    else if (labelOf(type, up).includes(' ')) labelOf(type, up).split(' ').forEach((line, i) => this.text(line, 0, i ? 13 : -14, i ? 22 : 20, '#fff', SIZE - 20, 5)); // over and under any notch
    else this.text(labelOf(type, up), 0, -2, type === 'expander' || type === 'expo' ? 34 : 28, '#fff', SIZE - 42, 6);
    d.names?.forEach((name, i) => { // the order matters, so name the ways in
      const s = d.ins[i];
      const [dx, dy] = STEP[(((s + Math.round(angle)) % 4) + 4) % 4];
      this.text(name, dx * (h - 3), dy * (h - 3) + 1, 15, INK);
    });
    const idle = n ? this.bodies.get(n.id)?.idle ?? 0 : 0;
    if (idle > 0.01) { // slightly faded, because its number goes nowhere
      const was = c.globalAlpha;
      c.save(); body(); this.box(-h, -h, SIZE, SIZE, 16); c.globalAlpha = was * 0.16 * idle; c.fillStyle = this.paint.now.cell; c.fill(); c.restore();
    }
    if (off) { c.save(); body(); this.box(-h, -h, SIZE, SIZE, 16); c.fillStyle = 'rgba(20,24,44,.45)'; c.fill(); c.restore(); }
    if (n?.trick) { // a green tick: well done, it worked
      const x = h - 6, y = -h + 6;
      c.beginPath(); c.arc(x, y, 14, 0, 7); c.fillStyle = '#2fae5f'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke();
      c.beginPath(); c.moveTo(x - 6, y); c.lineTo(x - 1.5, y + 5); c.lineTo(x + 6.5, y - 5); c.lineWidth = 4; c.lineCap = c.lineJoin = 'round'; c.stroke();
    }
    c.restore();
  }
}
