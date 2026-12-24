// Reads playtest logs out of emails: npm run logs -- emails.txt more.txt
// Paste as many emails as you like into a file. Only the parts from [NF1 to END] are read.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url), trackIn = defs => [...defs.split('export const TRACK')[1].split('];')[0].matchAll(/(?:piece|upgrade): '([^']+)'/g)].map(m => m[1]);
const TRACK = trackIn(readFileSync(new URL('src/defs.ts', root), 'utf8'));
/** The order things were won in, in the version a log came from. */
const trackOf = game => { try { return /^[0-9a-f]{7}$/.test(game) ? trackIn(execFileSync('git', ['show', `${game}:src/defs.ts`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) : TRACK; } catch { return TRACK; } };
const NAMES = 'id game screen days open active visits best won size land stops quiet awards coins spare boxes items'.split(' ');
const logs = new Map();
for (const file of process.argv.slice(2)) for (const [, body] of readFileSync(file, 'utf8').matchAll(/\[NF1([\s\S]*?)END\]/g)) {
  const log = {};
  let name = '';
  for (const word of body.replace(/^[> ]+/gm, '').split(/\s+/).filter(Boolean)) if (NAMES.includes(word)) log[name = word] = ''; else if (name) log[name] += word; // mail apps break long lines
  const old = logs.get(log.id);
  if (!old || +old.open <= +log.open) logs.set(log.id, log); // the latest from each factory
}
const all = [...logs.values()];
if (!all.length) { console.log('No logs found. Usage: npm run logs -- emails.txt'); process.exit(1); }

const min = s => (s === undefined ? '-' : s === 'x' ? 'before' : (s / 60).toFixed(1));
const pairs = s => Object.fromEntries((s || '').split(',').filter(Boolean).map(p => { const [k, ...v] = p.split(':'); return [k, v]; }));
const middle = v => { const n = v.filter(x => x !== undefined && x !== 'x').map(Number).sort((a, b) => a - b); return n.length ? min(n.length % 2 ? n[n.length >> 1] : (n[n.length / 2 - 1] + n[n.length / 2]) / 2) : '-'; };
const row = (name, cells) => console.log(name.padEnd(18) + cells.map(c => String(c).padStart(10)).join(''));
const times = (title, rows) => { console.log(`\n${title}`); for (const [name, v] of rows) if (v.some(x => x !== undefined)) row(name, [...v.map(min), middle(v), `${v.filter(x => x !== undefined).length}/${all.length}`]); };

console.log('Times are minutes with the game open. "before" means it happened before the log began.\n');
row('', [...all.map(l => l.id), 'middle', 'reached']);
row('version', all.map(l => l.game)); row('screen', all.map(l => l.screen)); row('minutes open', all.map(l => min(l.open))); row('minutes touching', all.map(l => min(l.active)));
row('visits', all.map(l => l.visits.split(':')[0])); row('best, in zeros', all.map(l => l.best)); row('achievements', all.map(l => l.awards));
const won = all.map(l => { const order = trackOf(l.game); return Object.fromEntries((l.won || '').split(',').filter(Boolean).map((t, i) => [order[i], t])); });
times('Won', TRACK.map(id => [id, won.map(w => w[id])]));
const sizes = all.map(l => pairs(l.size)), land = all.map(l => pairs(l.land.split(':').slice(1).join(':')));
const keys = list => [...new Set(list.flatMap(Object.keys))];
times('Biggest pulse', keys(sizes).sort((a, b) => a - b).map(z => [`10^${z}`, sizes.map(s => s[z]?.[0])]));
times('Pieces of land', keys(land).sort((a, b) => a - b).map(z => [z, land.map(s => s[z]?.[0])]));
const items = all.map(l => pairs(l.items));
console.log('\nBuilt or bought');
for (const id of keys(items).sort()) row(id, [...items.map(i => (i[id] ? i[id][1] ?? 1 : '-')), '', `${items.filter(i => i[id]).length}/${all.length}`]);
console.log('\nStopped (times, minutes)');
for (const why of ['power', 'loop', 'hole']) row(why, all.map(l => { const s = pairs(l.stops)[why]; return s ? `${s[0]}, ${min(s[1])}` : '-'; }));
console.log('\nLongest waits with nothing new (started at, minutes)');
for (const l of all) console.log(`${l.id}: ${(l.quiet || '').split(',').filter(Boolean).map(q => { const [a, b] = q.split(':'); return `${min(a)} for ${min(b)}`; }).join('; ') || 'none over a minute'}`);
