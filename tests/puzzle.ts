// Works out how to lay a puzzle box's recipe on the floor, to prove that every box can be opened.
import { Basic, EASY, MEDIUM, NODES, STEP, puzzleNumber } from '../src/defs';
import { GNode, Game } from '../src/game';
import { cmp } from '../src/num';

type Tree = { type: Basic; from: Tree[] };
export type Square = { type: Basic; cx: number; cy: number; rot: number };
const PIECE: Record<string, Basic> = { g: 'generator', i: 'inc', s: 'stacker', r: 'round', e: 'expander', a: 'adder', m: 'multiplier' };
/** Recipes that all fit on a box's land and one neighbour each side. Between them they satisfy every rule at every level tested. */
export const POOL = [...EASY, ...MEDIUM, ...['griri', 'gri giir', 'gsii gisr', 'gssr gi', 'gisirii', 'gisr gi', 'g g a r gi', 'g g a r g', 'gier gi g', 'gi', 'gis', 'gr', 'gie', 'gsi', 'gis gi g', 'gs', 'g g', 'g', 'gi g', 'gri', 'grii gsi', 'g gri', 'g gr', 'grss g', 'g geii', 'ge gsr', 'g gsr', 'g gri m', 'gi gi', 'g g a g g a g g', 'g g g', 'geir gri', 'gi gri', 'gi g g', 'gi geii', 'gies gi', 'ge gei', 'ge g g a', 'gri ger a', 'g gs', 'gri gei', 'gs ge', 'ge gri', 'grsi gi', 'g g g g', 'gs gri', 'gie gri a', 'giis', 'grsi', 'gesi g', 'gesi gi', 'geii', 'g g g gi', 'gs gsi', 'gisr gs', 'gs gis', 'g g gsi', 'g gsi', 'gsii', 'gris g', 'gis gi', 'grsi ge', 'gier', 'gssrii', 'gissii g', 'gsi ge', 'giss gs', 'gere gi', 'gs gs g', 'gr gre gre', 'gr giri', 'gr griri', 'g g gsr', 'g gir gri', 'ge gre', 'g gssr', 'gs ger', 'g gier', 'ger gsei', 'gsr giri']].filter((r, i, all) => all.indexOf(r) === i);
export function parse(recipe: string): Tree[] {
  const stack: Tree[] = [];
  for (const c of recipe.replace(/ /g, '')) { const type = PIECE[c], n = NODES[type].ins.length; stack.push({ type, from: n ? stack.splice(-n) : [] }); }
  return stack;
}
/** Pieces that open the box using only `open` squares, or null. The real game checks each idea. */
export function layout(g: Game, box: GNode, recipe: string, open: (x: number, y: number) => boolean, tries = 20000): Square[] | null {
  const used = new Map<string, Square>();
  const put = (t: Tree, cx: number, cy: number, dir: number, then: () => boolean): boolean => {
    const key = `${cx},${cy}`;
    if (tries-- < 0 || used.has(key) || !open(cx, cy)) return false;
    const d = NODES[t.type], rot = (dir - d.outs[0] + 4) % 4, sides = d.ins.map(s => (s + rot) % 4);
    used.set(key, { type: t.type, cx, cy, rot });
    const feed = (kids: Tree[]) => kids.reduceRight<() => boolean>((next, kid, i) => () => put(kid, cx + STEP[sides[i]][0], cy + STEP[sides[i]][1], (sides[i] + 2) % 4, next), then)();
    if (feed(t.from) || (t.from.length > 1 && feed([...t.from].reverse()))) return true;
    used.delete(key);
    return false;
  };
  const works = () => {
    const made = [...used.values()].map(s => g.spawn(s.type, s.cx, s.cy, 0n, s.rot));
    g.solve();
    const ok = cmp(box.made!, puzzleNumber(recipe, g.up)) === 0;
    for (const n of made) g.nodes.delete(n.id);
    g.solve();
    return ok;
  };
  const arms = (list: Tree[], sides: number[]): boolean => !list.length ? works()
    : sides.some(s => put(list[0], box.cx + STEP[s][0], box.cy + STEP[s][1], (s + 2) % 4, () => arms(list.slice(1), sides.filter(x => x !== s))));
  return arms(parse(recipe), [0, 1, 2, 3]) ? [...used.values()] : null;
}
