// Makes src/levels.ts and tests/solutions.ts: node tools/levels.mjs [seconds for each puzzle] [seed] [folder for working files]
// Takes a minute or two and most of the computer. Every run gives different puzzles, so only run it to replace them all.
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const [seconds = '15', seed = '1', dir = 'node_modules/.levels'] = process.argv.slice(2), parts = Math.max(1, Math.floor(availableParallelism() * 0.75));
mkdirSync(dir, { recursive: true });
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--ssr', 'tools/levels.ts', '--outDir', dir, '--logLevel', 'error']);
const files = await Promise.all(Array.from({ length: parts }, (_, k) => new Promise((yes, no) => {
  const out = join(dir, `part${k}.json`);
  execFile(process.execPath, [join(dir, 'levels.js'), out, k, parts, seed, seconds], (e, said) => (e ? no(e) : (said && console.log(said.trim()), yes(out))));
})));
const all = Object.assign({}, ...files.map(f => JSON.parse(readFileSync(f, 'utf8'))));
// The first three are made by hand: put a piece down, put two down, then feed one into another
const start = ['...', '.X.', '...'];
all[1] = [{ level: { goal: '1', map: start, has: 'g' }, solution: 'g0,1,0', at: 0, score: 0, used: 1, least: 1 }];
all[2] = [{ level: { goal: '2', map: start, has: 'gg' }, solution: 'g0,1,0 g1,0,1', at: 0, score: 0, used: 2, least: 2 }];
all[3] = [{ level: { goal: '2', map: start, has: 'gi' }, solution: 'g0,0,0 i1,0,0', at: 0, score: 0, used: 2, least: 2 }];
const goals = [], picked = [], missing = [];
for (let n = 1; n <= 100; n++) {
  // The closest to how hard it should be, but not the same number as one a little earlier
  const cost = m => m.at + 2 * goals.slice(-9).filter(g => g === m.level.goal).length + 0.5 * goals.filter(g => g === m.level.goal).length + (picked.some(p => p.level.has === m.level.has && p.level.goal === m.level.goal) ? 9 : 0);
  const best = (all[n] ?? []).sort((a, b) => cost(a) - cost(b))[0];
  if (!best) { missing.push(n); continue; }
  goals.push(best.level.goal); picked.push(best);
  console.log(String(n).padStart(3), best.level.goal.padEnd(17).slice(0, 17), best.level.has.padEnd(16), `used ${best.used} least ${best.least} score ${best.score.toFixed(1)}`, best.level.map.join('|').replace(/ /g, '_'));
}
if (missing.length) throw new Error(`Nothing for ${missing}. Try more seconds or another seed`);
const text = s => `'${s}'`;
writeFileSync('src/levels.ts', `// The puzzles, in order. Made by tools/levels.mjs: see Level in puzzle.ts for what it all means.\nimport type { Level } from './puzzle';\n\nexport const LEVELS: Level[] = [\n${picked.map((p, i) => `  { goal: ${text(p.level.goal)}, has: ${text(p.level.has)}, map: [${p.level.map.map(text).join(', ')}] },${i % 10 === 9 ? ` // ${i + 1}` : ''}`).join('\n')}\n];\n`);
writeFileSync('tests/solutions.ts', `// One way to solve each puzzle: a letter, its square and quarter turns for every piece. Made by tools/levels.mjs.\nexport const SOLUTIONS = [\n${picked.map(p => `  ${text(p.solution)},`).join('\n')}\n];\n`);
rmSync(dir, { recursive: true });
