// Puzzle Mode on screen. The shelf, the floor and the buttons for a chosen piece are the factory's: only what is said around them is different.
import { NODES, Piece, labelOf, aboutOf } from './defs';
import { ERAS, Painter } from './eras';
import { GNode, Prize } from './game';
import { LEVELS } from './levels';
import type { Log } from './log';
import { Num, fmt, short } from './num';
import { Progress, PuzzleGame, firstOf, setMode, storeProgress, wishOf, wishText } from './puzzle';
import { sound } from './sound';
import { $, SMALL, UI, burst, el, openSheet, put, turnTo } from './ui';
import { exact, wrongText } from './view';

const NAMES = { prime: 'a prime', square: 'a square number', triangle: 'a triangle number', palindrome: 'a palindrome' };
/** Colours change as the puzzles get harder, and the last one has the golden ones. */
export const eraFor = (n: number) => (n === LEVELS.length ? ERAS.length - 1 : Math.floor(((n - 1) * (ERAS.length - 1)) / LEVELS.length));
/** Exact while it can be read, then its name. */
const say = (n: Num) => { const t = exact(n); return t === short(n) ? fmt(n) : t; };

/** The puzzle to play, with whatever was left on its floor. */
export function openPuzzle(p: Progress): PuzzleGame {
  const g = new PuzzleGame(LEVELS[p.now - 1]);
  g.restore(p.layouts[p.now] ?? '');
  g.done = p.solved.has(p.now) && g.met; // cheered already
  g.solve();
  return g;
}

export class PuzzleUI extends UI {
  private numbers: HTMLElement[] = [];
  private solvedCount = el('div', 'purse');

  constructor(private puzzle: PuzzleGame, private progress: Progress, private owner: string, private recolor: () => void) {
    super(puzzle, null as unknown as Log, () => {});
    document.body.classList.add('puzzle');
    for (const id of ['shopBtn', 'awardBtn', 'thingsBtn', 'treeBtn', 'power']) $(id).hidden = true;
    put($('modeBtn').children[0] as HTMLElement, '🏭'); put($('modeBtn').children[1] as HTMLElement, 'Factory');
    $('modeBtn').onclick = () => { setMode(false); location.reload(); };
    $('listBtn').hidden = $('nextBtn').hidden = false;
    $('listBtn').onclick = () => { this.openPage('puzzles'); this.numbers[this.progress.now - 1].scrollIntoView({ block: 'center' }); };
    $('nextBtn').onclick = () => this.go(this.progress.now % LEVELS.length + 1);
    $('total').title = '';
    $('total').onclick = () => this.inspect(this.puzzle.box);
    const grid = el('div', 'levels');
    LEVELS.forEach((_, i) => { const b = el('button', 'level', `${i + 1}`); b.onclick = () => { $('puzzles').hidden = true; this.go(i + 1); }; grid.append(b); this.numbers.push(b); });
    $('puzzles').replaceChildren(this.top('puzzles', '🧩 Puzzles', this.solvedCount), el('p', 'more', 'Play them in order, or pick any one you like!'), grid);
  }
  start() { super.start(); this.meet(); }

  /** Keep what is on the floor for next time. The right number counts at once, even if nobody waits for the box to burst. */
  save = () => { const p = this.progress, text = this.puzzle.layout(); if (this.puzzle.met) p.solved.add(p.now); if (text) p.layouts[p.now] = text; else delete p.layouts[p.now]; storeProgress(p); };

  /** Turn to another puzzle. */
  go(n: number) {
    this.save();
    this.progress.now = n;
    this.game = this.puzzle = openPuzzle(this.progress);
    storeProgress(this.progress);
    this.view.paint = new Painter(eraFor(n)); this.view.eraNow = eraFor(n); sound.setEra(eraFor(n)); this.recolor();
    $('toasts').replaceChildren(); $('shelf').scrollLeft = 0;
    this.view.show(this.puzzle);
    this.tick();
    this.meet();
  }
  /** Introduces any piece that turns up here for the first time. */
  private meet() {
    const { now, solved } = this.progress, all = [...this.puzzle.has.keys()].filter(t => firstOf(t as Piece) === now) as Piece[];
    if (solved.has(now) || !all.length || this.puzzle.pieces.length) return;
    const box = this.open(...all.flatMap(t => {
      const d = NODES[t], chip = el('div', 'chip found', labelOf(t, this.game.up));
      chip.style.setProperty('--c', d.color); chip.style.setProperty('--d', d.dark);
      return [el('h2', '', `New piece: ${d.name}!`), chip, el('p', '', aboutOf(t, this.game.up))];
    }), this.row(["Let's go!", () => box.close(), 'buy']));
    this.settle(box);
    sound.play('treasure');
  }

  frame() { this.follow(); }
  /** Refresh everything on screen. */
  tick() {
    const g = this.puzzle, v = this.view, { now, solved } = this.progress, w = wishOf(g.level.goal), title = `${this.owner ? `${this.owner}'s puzzles` : 'Puzzles'} · ${now} of ${LEVELS.length}`;
    put($('title'), title);
    if (document.title !== title) document.title = title;
    const least = w.least === undefined ? '' : say(w.least);
    put($('total'), `Make ${w.rule ? `${NAMES[w.rule]}${least && `, ${least}+`}` : least ? `${least} or more` : say(w.want!)}`);
    const made = g.box.made ?? 0n;
    put($('gain'), !g.running ? 'Stopped!' : g.met ? (SMALL.matches ? `✓ ${short(made)}` : `✓ ${say(made)} is right!`) : `Now: ${SMALL.matches ? short(made) : say(made)}`);
    $('rate').classList.toggle('off', !g.running); $('rate').classList.toggle('done', g.met);
    put($('prize'), '🧩'); put($('goal'), `${solved.size} solved`);
    put(this.solvedCount, `${solved.size} of ${LEVELS.length}`);
    if (!$('puzzles').hidden) this.numbers.forEach((b, i) => { b.className = `level${solved.has(i + 1) ? ' solved' : ''}${i + 1 === now ? ' now' : ''}`; b.setAttribute('aria-label', `Puzzle ${i + 1}${solved.has(i + 1) ? ', solved' : ''}`); });
    for (const [type, c] of this.cards) {
      c.root.hidden = !g.isUnlocked(type);
      if (c.root.hidden) continue;
      put(c.chip, labelOf(type, g.up)); c.chip.classList.toggle('two', labelOf(type, g.up).includes(' '));
      put(c.price, `${g.spare(type)} left`);
      c.root.classList.toggle('poor', g.spare(type) < 1); c.root.classList.toggle('on', v.placing === type);
    }
    $('nextBtn').classList.toggle('ready', solved.has(now) && g.met);
    if (v.sel?.kind === 'node' && !g.nodes.has(v.sel.id)) v.sel = null;
    const h = this.hint();
    $('hint').hidden = !h; put($('hint'), h);
    this.tip();
    $('clearBtn').classList.toggle('away', !g.pieces.length || !!v.sel || !!v.placing || v.carrying);
    $('modeBtn').classList.toggle('away', !!this.view.sel || !!this.view.placing || this.view.carrying);
    document.documentElement.style.setProperty('--under', `${document.querySelector('header')!.getBoundingClientRect().bottom}px`);
  }

  protected hint(): string {
    const g = this.puzzle, { now, solved } = this.progress;
    if (this.view.placing || openSheet()) return '';
    if (g.loop || g.hole) return super.hint();
    if (now > 3 || solved.has(now) || g.met) return '';
    if (!g.pieces.length) return 'Tap a piece at the bottom, then a square next to the box!';
    if (g.pieces.some(n => !n.useful)) return 'The orange arrow has to point at the box. Tap a piece to choose it, then tap it again to turn it!';
    return `The box wants ${wishText(g.box, say)}`;
  }
  protected lacks(type: Piece): boolean {
    if (this.puzzle.spare(type) > 0) return false;
    this.nope(`Every ${NODES[type].name} is already on the floor`, this.cards.get(type)!.root);
    return true;
  }
  inspect = (n: GNode) => {
    sound.play('tap');
    const g = this.puzzle;
    this.toast(g.met ? `${say(n.made!)} is just right!` : `The box wants ${wishText(n, say)}${n.made ? `. ${say(n.made)}? ${wrongText(n, n.made)}` : ''}`);
  };

  /** The box burst open: solved! */
  opened = (_: Prize) => {
    const p = this.progress, chip = el('div', 'chip found', `${p.now}`);
    this.save(); turnTo(); this.view.cancel(); this.view.select(null);
    chip.style.setProperty('--c', '#1f8f5f'); chip.style.setProperty('--d', '#166a46');
    // The next one not solved yet, going round to the start again
    const next = LEVELS.map((_, i) => (p.now + i) % LEVELS.length + 1).find(n => !p.solved.has(n)), all = !next;
    const box = this.open(el('h2', all ? 'winner' : '', all ? 'You solved every puzzle!' : `Puzzle ${p.now} solved!`), all ? el('div', 'cup', '🏆') : chip,
      el('p', 'digits', `You made ${say(this.puzzle.box.made!)}`), el('p', '', `${p.solved.size} of ${LEVELS.length} solved`),
      this.row(...(next ? [['Next puzzle', () => { box.close(); this.go(next); }, 'buy yes'] as [string, () => void, string]] : []), ['Stay here', () => box.close()]));
    box.classList.toggle('gold', all); box.addEventListener('close', () => box.classList.remove('gold'), { once: true });
    this.settle(box);
    if (all) sound.play('win'); else sound.play('treasure');
    this.view.party(all || p.now % 10 === 0); burst(all ? $('dialog') : chip, 26, 210);
    this.tick();
  };

  protected menu() {
    const d = this.open(el('h2', '', 'Menu'),
      this.row(['Keep playing', () => d.close(), 'buy'], ['Find my puzzle', () => { this.view.fit(); d.close(); }], ['Go to my factory', () => { setMode(false); location.reload(); }]),
      this.row(this.toggle('music'), this.toggle('effects')),
      el('h3', '', 'For grown-ups'), el('p', '', 'The save code in the factory menu keeps solved puzzles safe too.'),
      this.row(['Start all puzzles over', () => this.confirm("Forget every solved puzzle and start again? You can't undo this.", () => { d.close(); this.progress.solved.clear(); this.progress.layouts = {}; this.puzzle.clear(); this.go(1); }), 'del']));
  }
}
