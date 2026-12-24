import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

/** Which version a playtest log came from. */
const build = () => { try { return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; } };

// GitHub Pages serves the game from a folder, so every link has to be relative.
export default defineConfig(({ command }) => ({ base: './', define: { __BUILD__: JSON.stringify(command === 'build' ? build() : 'dev') } }));
