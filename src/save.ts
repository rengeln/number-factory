import { BOX_COINS, CHUNK, NODES, NodeType, Special, TRACK, UPGRADES, SPECIALS, distance, goalFor, isSpecial, powerOf, spot, winIds } from './defs';
import { ACHIEVEMENTS } from './achievements';
import { GNode, Game } from './game';
import { Num, add, gt, gte, parseNum, pow10 } from './num';

export const SAVE_VERSION = 25;
/** The order things were won in up to version 16. */
const WAS = ['adder', 'generator.val', 'stacker', 'pulse', 'splitter', 'inc.val', 'round', 'stacker.val', 'crit.chance', 'multiplier', 'land', 'expander', 'round.val', 'crit.bonus', 'expo'];
/** And in version 17. */
const WAS17 = ['adder', 'generator.val', 'stacker', 'crit.chance', 'pulse', 'inc.val', 'splitter', 'crit.bonus', 'stacker.val', 'round', 'multiplier', 'land', 'expander', 'round.val', 'expo'];
/** And in version 18. */
const WAS18 = ['adder', 'generator.val', 'round', 'stacker', 'crit.chance', 'pulse', 'inc.val', 'round.val', 'splitter', 'stacker.val', 'crit.bonus', 'multiplier', 'expander', 'land', 'expo'];
/** And in version 19. */
const WAS19 = ['crit.chance', 'adder', 'generator.val', 'round', 'stacker', 'pulse', 'inc.val', 'round.val', 'splitter', 'stacker.val', 'crit.bonus', 'multiplier', 'expander', 'land', 'expo'];
/** And in version 20. Incrementers were there from the start. */
const WAS20 = ['crit.chance', 'generator.val', 'adder', 'round', 'stacker', 'pulse', 'inc.val', 'round.val', 'splitter', 'stacker.val', 'crit.bonus', 'multiplier', 'expander', 'land', 'expo'];
/** And in version 21. */
const WAS21 = ['inc', 'round', 'stacker', 'adder', 'generator.val', 'inc.val', 'round.val', 'stacker.val', 'splitter', 'multiplier', 'expander', 'expo'];
/** And in version 22. */
const WAS22 = ['inc', 'round', 'stacker', 'generator.val', 'adder', 'inc.val', 'round.val', 'stacker.val', 'splitter', 'multiplier', 'expander', 'expo'];
/** Achievements that have since been made harder. Whoever earned the old one keeps it, and its coins. */
const RENAMED: Record<string, string> = { land12: 'land45', land20: 'land45', land40: 'land60', chest8: 'chest10', chest12: 'chest15', far4: 'far5', far6: 'far8' };
const KEY = 'number-factory.save';

interface Common {
  at: number; owner: string; total: string; peak: string; earned?: string; biggest: string;
  chunks: string[]; ups: Record<string, number>;
}
/** Versions 1 to 4 had different pieces and plain land. */
interface Old extends Common { v: 1 | 2 | 3 | 4; nodes: { spent: string }[] }
/** Before version 7 there could be Power Plants next to the Exit. Version 5 called Generators "constant" and sold new pieces as upgrades. */
interface Save extends Common {
  v: 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25; seed: number;
  /** Special pieces found, boxes opened, and the puzzle on each box still shut, by land. Before version 8 every box was a chest. Version 8 boxes counted down, and there were no chests past the first. */
  found?: Special[]; opened?: number; boxes?: string[] | Record<string, string | number>; best?: string; wish?: string[];
  /** Things won, and the goal for the next. Before version 12 pieces came at a fixed best, and upgrades were always for sale. */
  won?: number; goal?: string;
  /** Achievements, coins spent, pieces from the Shop and counts. New in version 15. */
  got?: string[]; spent?: number; treasure?: number; purses?: number; bought?: Special[]; stats?: Record<string, number>;
  /** The Exit and Power Plants are left out: the land puts them back. */
  nodes: { id: number; type: NodeType; cx: number; cy: number; rot: number; spent: string }[];
}

/** The best pulse that won each piece before version 12. */
const ONCE: Partial<Record<NodeType, Num>> = { inc: 0n, adder: 5n, stacker: 10n, splitter: 15n, round: 25n, multiplier: 50n, expander: 100n, expo: pow10(48) };

const landOf = (n: GNode) => `${Math.floor(n.cx / CHUNK)},${Math.floor(n.cy / CHUNK)}`;

export function toText(g: Game, now = Date.now()): string {
  const s: Save = {
    v: SAVE_VERSION, at: now, owner: g.owner, seed: g.seed,
    total: g.total.toString(), peak: g.peak.toString(), earned: g.earned.toString(), biggest: g.biggest.toString(), best: g.best.toString(), won: g.won, goal: g.goal.toString(), wish: [...g.wish], found: g.found, opened: g.opened,
    boxes: Object.fromEntries([...g.nodes.values()].filter(n => n.type === 'box').map(n => [landOf(n), n.puzzle!])),
    got: [...g.got], spent: g.spent, treasure: g.treasure, purses: g.purses, bought: g.bought, stats: g.stats,
    chunks: [...g.chunks], ups: g.ups,
    nodes: [...g.nodes.values()].filter(n => !g.isFixed(n.id))
      .map(n => ({ id: n.id, type: n.type, cx: n.cx, cy: n.cy, rot: n.rot, spent: n.spent.toString() })),
  };
  return JSON.stringify(s);
}

/** Throws if the text isn't a usable save. */
export function fromText(text: string): { game: Game; at: number } {
  const raw = JSON.parse(text), s = (raw?.v === 5 ? JSON.parse(text.replace(/"constant(?=[".])/g, '"generator')) : raw) as Old | Save;
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25].includes(s?.v)) throw new Error('Unknown save version');
  // Older layouts don't work with today's pieces. Keep the land, total and any upgrades
  // that still exist, and refund every piece.
  const now = 'seed' in s, boxed = now && s.v >= 8 ? s : null;
  const g = now ? new Game(Number(s.seed) || 0) : Game.fresh();
  g.owner = String(s.owner ?? '');
  g.total = parseNum(s.total); g.peak = parseNum(s.peak); g.earned = parseNum(s.earned ?? s.peak); g.biggest = parseNum(s.biggest);
  for (const c of s.chunks) if (/^-?\d+,-?\d+$/.test(c)) { const [x, y] = c.split(',').map(Number); g.claim(x, y); }
  const shut = Array.isArray(boxed?.boxes) ? boxed.boxes : Object.keys(boxed?.boxes ?? {}), puzzles = now && s.v >= 10 && !Array.isArray(s.boxes) ? s.boxes : null;
  g.opened = Number(boxed?.opened) || 0; g.found = (boxed?.found ?? []).filter(isSpecial);
  if (now) {
    g.got = new Set((s.got ?? []).map(id => RENAMED[id] ?? id).filter(id => ACHIEVEMENTS.some(a => a.id === id)));
    g.bought = (s.bought ?? []).filter(isSpecial); g.spent = Math.max(0, Number(s.spent) || 0);
    // Boxes opened before they had coins in them pay now
    g.treasure = Math.max(0, Number(s.treasure ?? BOX_COINS * g.opened) || 0); g.purses = Math.max(0, Math.floor(Number(s.purses) || 0));
    for (const [id, n] of Object.entries(s.stats ?? {})) if (Number(n) > 0) g.stats[id] = Number(n);
  }
  /** Before version 10 chests and boxes were in other places. This land has already given its prize if it had one then. */
  const taken = (land: string) => {
    if (s.v >= 10) return true;
    const [x, y] = land.split(',').map(Number), d = distance(x, y), i = spot(g.seed, x, y);
    return i >= d && i < 2 * d ? !shut.includes(land) : s.v === 9 && d > 1 && i >= 2 * d && i < 2.5 * d;
  };
  if (!boxed) for (const c of g.chunks) if (c !== '0,0' && taken(c)) g.found.push(SPECIALS[g.found.length % 6]); // the six there were then
  let nth = g.opened;
  for (const n of [...g.nodes.values()]) if (n.type === 'box') { if (shut.includes(landOf(n))) g.setPuzzle(n, Number(puzzles?.[landOf(n)] ?? nth++)); else g.nodes.delete(n.id); }
  for (const u of UPGRADES) if (s.ups[u.id]) g.ups[u.id] = Math.min(u.max, Number(s.ups[u.id]));
  for (const c of g.chunks) { const [x, y] = c.split(',').map(Number); if (g.feature(x, y) === 'chest' && !taken(c)) g.award('chest'); } // land that has a chest now
  if (now && s.v < 16) for (let i = 0; i < (Number(s.ups['plants.far']) || 0); i++) g.award('chest'); // Far-away power is gone: have something else instead
  if (Number(s.ups.pass)) g.ups.pass = 1;
  g.best = parseNum(('best' in s && s.best) || s.biggest);
  if ('wish' in s) for (const id of s.wish ?? []) { const u = UPGRADES.find(x => x.id === id); if (u && !u.boxed && g.up(id) < u.max) g.wish.add(id); }
  let next: string | undefined; // what an older factory was heading for
  let hadRound = now && s.nodes.some(n => n.type === 'round');
  if (now && s.v >= 12) {
    const won = Math.floor(Number(s.won) || 0), was = s.v < 17 ? WAS : s.v < 18 ? WAS17 : s.v < 19 ? WAS18 : s.v < 20 ? WAS19 : s.v < 21 ? WAS20 : s.v < 22 ? WAS21 : s.v < 23 ? WAS22 : null;
    // Version 16 put critical chance before the Multiplier, and critical bonus before the Exponentiator.
    g.won = Math.max(0, Math.min(was?.length ?? TRACK.length, s.v >= 16 || won <= 8 ? won : won === 13 ? 15 : won + 1));
    // Versions 17 and 19 put criticals first, 18 Round Up, and 20 Generator levels before the Adder. In 21 only what changes the numbers is won, in 22 Generator levels go before the Adder again, and in 23 Incrementer levels come with them. Whoever had something keeps it, and gets what now comes before it.
    if (was) { const had = [...(g.won || gte(g.best, TRACK[0].at) || s.nodes.some(n => n.type === 'inc') ? ['inc'] : []), ...was.slice(0, g.won)]; next = was[g.won]; hadRound ||= had.includes('round'); g.won = TRACK.reduce((most, w, i) => (winIds(w).some(id => had.includes(id)) ? i + 1 : most), 0); }
  }
  // Nothing anyone already has is taken away, nor anything that comes before it.
  else { hadRound ||= gte(g.best, ONCE.round!); TRACK.forEach(({ piece, upgrade, also = [] }, i) => { if (piece ? gte(g.best, ONCE[piece]!) || s.ups[piece] || (now && s.nodes.some(n => n.type === piece)) : [upgrade!, ...also].some(id => g.up(id))) g.won = i + 1; }); }
  // Before version 22 nobody counted stars earned, and nothing waited for them. What was on sale stays on sale.
  if (s.v < 22 && g.won) for (const u of UPGRADES) if (u.after && gt(u.after, g.earned)) g.earned = u.after;
  // Before version 25 criticals went on sale after 20 stars, and the first two chests held other things. Whoever got that far has what they hold now.
  if (s.v < 25) {
    const chests = [...g.chunks].filter(c => { const [x, y] = c.split(',').map(Number); return g.feature(x, y) === 'chest'; }).length;
    if (!g.up('crit.chance') && (chests || gte(g.earned, 20n))) g.ups['crit.chance'] = 1;
    if (chests > 1) g.ups.pass = 1;
  }
  // Before version 18 Round Up started at 10, which is now its second level.
  if (s.v < 18 && (hadRound || g.up('round.val'))) g.ups['round.val'] = g.up('round.val') + 1;
  const to = TRACK[g.won], goal = now && s.v >= 12 && s.goal && (s.v >= 23 || (to && next === (to.piece ?? to.upgrade) && !(s.v < 16 && (s.won === 8 || s.won === 12)))) ? parseNum(s.goal) : 0n;
  // Goals were once set higher, so a saved one is only kept if it is no harder than today's.
  g.goal = goalFor(g.won, g.best);
  if (gt(goal, 0n) && gt(g.goal, goal)) g.goal = goal;
  if (!now) for (const n of s.nodes) g.total = add(g.total, parseNum(n.spent));
  else {
    for (const n of s.nodes) {
      // Version 24 put a Power Plant next to the Exit. Whatever was in its place is refunded.
      if (s.v < 24 && [...g.nodes.values()].some(p => p.type === 'plant' && g.plantDistance(p) === 1 && p.cx === n.cx && p.cy === n.cy)) { g.total = add(g.total, parseNum(n.spent)); continue; }
      if (!NODES[n.type] || n.type === 'exit' || n.type === 'plant' || n.type === 'box' || !Number.isInteger(n.cx) || !Number.isInteger(n.cy) || !g.isFree(n.cx, n.cy)) throw new Error('Bad piece');
      if (isSpecial(n.type) && g.spare(n.type) < 1) throw new Error('Special piece was never found');
      g.spawn(n.type, n.cx, n.cy, parseNum(n.spent), (((Number(n.rot) || 0) % 4) + 4) % 4);
    }
  }
  g.solve();
  // Before version 14 powerful pieces needed less power, and near plants gave more power. A factory whose power came from one of those plants, or down a line of Stackers from before version 11, when they went straight on,
  // would be stuck. Powerful pieces are refunded, newest first, until it runs.
  // In version 16 far-away power went.
  if (s.v < 16) for (const n of [...g.nodes.values()].reverse()) if (g.short && !g.isFixed(n.id) && powerOf(n.type)) g.remove(n.id);
  // Before version 24 Stackers needed no power. Refund the ones that no Power Plant depends on, newest first, then whatever else it takes.
  if (s.v < 24) {
    for (const n of [...g.nodes.values()].reverse()) if (g.short && n.type === 'stacker') {
      const had = g.supply;
      g.nodes.delete(n.id); g.solve();
      if (g.supply < had) { g.nodes.set(n.id, n); g.solve(); } else g.total = add(g.total, n.spent);
    }
    for (const n of [...g.nodes.values()].reverse()) if (g.short && !g.isFixed(n.id) && powerOf(n.type)) g.remove(n.id);
  }
  return { game: g, at: Number(s.at) || Date.now() };
}

export const store = (g: Game) => localStorage.setItem(KEY, toText(g));

export function load(): ReturnType<typeof fromText> | null {
  const text = localStorage.getItem(KEY);
  if (!text) return null;
  try { return fromText(text); } catch (e) {
    // Never throw a factory away: keep the unreadable save for rescue.
    console.error('Could not read save', e);
    localStorage.setItem(`${KEY}.broken`, text);
    return null;
  }
}
export const wipe = () => localStorage.removeItem(KEY);
/** Whose factory it is, without opening it. */
export function ownerName(): string { try { return String(JSON.parse(localStorage.getItem(KEY) ?? 'null')?.owner ?? ''); } catch { return ''; } }
