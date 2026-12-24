import { eraOf } from './eras';
import { Game } from './game';
import { loadLog, storeLog, wipeLog } from './log';
import { fmt } from './num';
import { load, store, toText, wipe } from './save';
import { sound } from './sound';
import { UI } from './ui';
import { View } from './view';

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
const view = new View(document.getElementById('floor') as HTMLCanvasElement, game, {
  toast: t => ui.nope(t), selected: () => ui.tick(), place: ui.place, inspect: ui.inspect, opened: ui.opened,
}, eraOf(game.best));
ui.view = view;
ui.start();
view.onBank = () => ui.bank();
view.eraNow = eraOf(game.best);
sound.setEra(view.eraNow);
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, () => { log.touch(); sound.wake(); }, { capture: true }); // browsers need a tap before any sound
const recolor = () => { for (const k of ['navy', 'card', 'paper', 'line', 'ground'] as const) document.documentElement.style.setProperty(`--${k}`, view.paint.now[k]); };
recolor();
if (import.meta.env.DEV) Object.assign(window, { game, view, toText, sound });

const save = () => { if (leaving) return; store(game); storeLog(log); };
const welcomeBack = (seconds: number) => {
  const got = game.collectAway(seconds);
  if (got !== 0n && seconds > 60) ui.away(fmt(got));
};
if (saved) welcomeBack((Date.now() - saved.at) / 1000);
if (!game.owner) ui.askName(save);
navigator.storage?.persist?.();

let last = Date.now(), lastFrame = performance.now(), sinceTick = 1, sinceSave = 0;
function frame(now: number) {
  const seconds = Math.max(0, (Date.now() - last) / 1000);
  last = Date.now();
  if (seconds > 10) welcomeBack(seconds); else game.step(seconds);
  log.watch(game, seconds);
  view.takeEvents();
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (view.paint.step(dt)) recolor();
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
