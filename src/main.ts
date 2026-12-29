import { eraOf } from './eras';
import { Game } from './game';
import { loadLog, storeLog, wipeLog } from './log';
import { fmt } from './num';
import { inPuzzles, loadProgress } from './puzzle';
import { PuzzleUI, eraFor, openPuzzle } from './puzzle-ui';
import { load, ownerName, store, toText, wipe } from './save';
import { sound } from './sound';
import { UI } from './ui';
import { View } from './view';

/** What both modes need: a floor, colours, and something to do every frame. Changing mode loads the page again. */
function run(ui: UI, game: Game, era: number, save: () => void, step: (seconds: number) => void) {
  const view = new View(document.getElementById('floor') as HTMLCanvasElement, game, {
    toast: t => ui.nope(t), selected: () => ui.tick(), place: ui.place, inspect: n => ui.inspect(n), opened: p => ui.opened(p),
  }, era);
  ui.view = view;
  view.onBank = () => ui.bank();
  view.eraNow = era;
  sound.setEra(era);
  ui.start();
  addEventListener('pointerdown', () => sound.wake(), { capture: true }); // browsers need a tap before any sound
  addEventListener('pointerup', () => sound.wake(), { capture: true }); addEventListener('keydown', () => sound.wake(), { capture: true });
  recolor(view);
  navigator.storage?.persist?.();

  let last = Date.now(), lastFrame = performance.now(), sinceTick = 1, sinceSave = 0;
  function frame(now: number) {
    const seconds = Math.max(0, (Date.now() - last) / 1000);
    last = Date.now();
    step(seconds);
    view.takeEvents();
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (view.paint.step(dt)) recolor(view);
    view.draw(dt);
    ui.frame(dt);
    sinceTick += dt; sinceSave += dt;
    if (sinceTick > 0.15) { sinceTick = 0; ui.tick(); }
    if (sinceSave > 5) { sinceSave = 0; save(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);
  return view;
}
const recolor = (view: View) => { for (const k of ['navy', 'card', 'paper', 'line', 'ground'] as const) document.documentElement.style.setProperty(`--${k}`, view.paint.now[k]); };

function factory() {
  const saved = load();
  const game = saved?.game ?? Game.fresh();
  const log = loadLog(game, !!saved);
  log.open(game);
  let leaving = false;
  const ui = new UI(game, log, next => {
    leaving = true; // stop the old factory from saving over the new one
    if (next) store(next); else wipe();
    wipeLog();
    location.reload();
  });
  const save = () => { if (leaving) return; store(game); storeLog(log); };
  const welcomeBack = (seconds: number) => {
    const got = game.collectAway(seconds);
    if (got !== 0n && seconds > 60) ui.away(fmt(got));
  };
  for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, () => log.touch(), { capture: true });
  const view = run(ui, game, eraOf(game.best), save, seconds => {
    if (seconds > 10) welcomeBack(seconds); else game.step(seconds);
    log.watch(game, seconds);
  });
  if (import.meta.env.DEV) Object.assign(window, { game, view, toText, sound });
  if (saved) welcomeBack((Date.now() - saved.at) / 1000);
  if (!game.owner) ui.askName(save);
}

function puzzles() {
  const progress = loadProgress(), game = openPuzzle(progress), ui: PuzzleUI = new PuzzleUI(game, progress, ownerName(), () => recolor(ui.view));
  const view = run(ui, game, eraFor(progress.now), ui.save, seconds => ui.view.game.step(Math.min(1, seconds)));
  if (import.meta.env.DEV) Object.assign(window, { view, ui, progress });
}

if (inPuzzles()) puzzles(); else factory();
